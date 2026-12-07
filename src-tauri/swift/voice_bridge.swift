import Foundation
import AVFoundation
import Speech
import CoreMedia

// C-ABI callback types exposed to Rust
// eventKind:
//   0 = status (message)
//   1 = level (float value in text e.g. "0.42")
//   2 = partial (volatile / in-progress text)
//   3 = final (finalized chunk text)
//   4 = error (error message)
//   5 = engine_detail (e.g. "macOS 26 SpeechAnalyzer" or "SFSpeechRecognizer")
public typealias RacoonVoiceEventCb = @convention(c) (Int32, UnsafePointer<CChar>, UnsafeMutableRawPointer?) -> Void
public typealias RacoonVoicePcmCb = @convention(c) (UnsafePointer<Float>, Int32, UnsafeMutableRawPointer?) -> Void
public typealias RacoonVoiceProgressCb = @convention(c) (Double, UnsafePointer<CChar>, UnsafeMutableRawPointer?) -> Void

private func allocCString(_ s: String) -> UnsafeMutablePointer<CChar> {
    return strdup(s)
}

@_cdecl("racoon_voice_free_string")
public func racoon_voice_free_string(_ ptr: UnsafeMutablePointer<CChar>?) {
    if let p = ptr {
        free(p)
    }
}

private struct SendableRawPtr: @unchecked Sendable {
    let raw: UnsafeMutableRawPointer?
}

private struct SendablePCMBuffer: @unchecked Sendable {
    let buffer: AVAudioPCMBuffer
}

private func emitEvent(_ cb: RacoonVoiceEventCb?, _ kind: Int32, _ msg: String, _ ud: UnsafeMutableRawPointer?) {
    guard let cb = cb else { return }
    msg.withCString { cstr in
        cb(kind, cstr, ud)
    }
}

private func jsonEscape(_ s: String) -> String {
    var out = ""
    out.reserveCapacity(s.count + 8)
    for ch in s {
        switch ch {
        case "\\": out += "\\\\"
        case "\"": out += "\\\""
        case "\n": out += "\\n"
        case "\r": out += "\\r"
        case "\t": out += "\\t"
        default: out.append(ch)
        }
    }
    return out
}

private func clonePCMBuffer(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
    guard buffer.frameLength > 0,
          let copy = AVAudioPCMBuffer(pcmFormat: buffer.format, frameCapacity: buffer.frameLength)
    else { return nil }
    copy.frameLength = buffer.frameLength
    let chCount = Int(buffer.format.channelCount)
    if let src = buffer.floatChannelData, let dst = copy.floatChannelData {
        let bytes = Int(buffer.frameLength) * MemoryLayout<Float>.size
        for c in 0..<chCount {
            memcpy(dst[c], src[c], bytes)
        }
        return copy
    }
    if let src = buffer.int16ChannelData, let dst = copy.int16ChannelData {
        let bytes = Int(buffer.frameLength) * MemoryLayout<Int16>.size
        for c in 0..<chCount {
            memcpy(dst[c], src[c], bytes)
        }
        return copy
    }
    return nil
}

// MARK: - Active Session State

private final class VoiceCaptureController: @unchecked Sendable {
    static let shared = VoiceCaptureController()

    private let lock = NSLock()
    /// Dedicated serial worker queue so CoreAudio's realtime tap thread NEVER
    /// blocks on AAC encoding, AVAudioConverter resampling, or Tauri IPC callbacks.
    private let ioQueue = DispatchQueue(label: "com.racoon.voice.io", qos: .userInitiated)

    private var engine: AVAudioEngine?
    private var audioFile: AVAudioFile?
    private var startTime: Date?
    private var isRunning = false
    private var lastLevelEmit: TimeInterval = 0
    private var sessionToken: UInt64 = 0

    // SpeechAnalyzer (macOS 26+)
    private var analyzerContinuation: Any? // AsyncStream<AnalyzerInput>.Continuation
    private var analyzerTask: Task<Void, Never>?
    private var resultTask: Task<Void, Never>?
    private var activeAnalyzer: Any? // SpeechAnalyzer
    private var prewarmedLocale: String?
    private var prewarming = false

    // Legacy SFSpeechRecognizer fallback
    private var legacyRequest: SFSpeechAudioBufferRecognitionRequest?
    private var legacyTask: SFSpeechRecognitionTask?
    private var legacyRecognizer: SFSpeechRecognizer?

    // Active callbacks
    private var eventCb: RacoonVoiceEventCb?
    private var pcmCb: RacoonVoicePcmCb?
    private var userData: UnsafeMutableRawPointer?

    // PCM converter for 16kHz mono Float32 (Sherpa-ONNX & SenseVoice hybrid refiner)
    private var pcmConverter: AVAudioConverter?
    private var pcmTargetFormat: AVAudioFormat?

    // SpeechAnalyzer converter (16kHz mono Int16)
    private var analyzerConverter: AVAudioConverter?
    private var analyzerTargetFormat: AVAudioFormat?

    func checkAppleStatus(localeId: String) -> String {
        let micAuth = AVCaptureDevice.authorizationStatus(for: .audio)
        let micStr: String
        switch micAuth {
        case .authorized: micStr = "authorized"
        case .denied: micStr = "denied"
        case .restricted: micStr = "restricted"
        case .notDetermined: micStr = "not_determined"
        @unknown default: micStr = "unknown"
        }

        let speechAuth = SFSpeechRecognizer.authorizationStatus()
        let speechStr: String
        switch speechAuth {
        case .authorized: speechStr = "authorized"
        case .denied: speechStr = "denied"
        case .restricted: speechStr = "restricted"
        case .notDetermined: speechStr = "not_determined"
        @unknown default: speechStr = "unknown"
        }

        var analyzerAvailable = false
        var installed = false
        var supported = false
        var detail = "SFSpeechRecognizer"

        if #available(macOS 26.0, *) {
            let sem = DispatchSemaphore(value: 0)
            Task {
                let reqLocale = Locale(identifier: localeId.isEmpty ? "zh-CN" : localeId)
                var resolved = await DictationTranscriber.supportedLocale(equivalentTo: reqLocale)
                if resolved == nil {
                    resolved = await SpeechTranscriber.supportedLocale(equivalentTo: reqLocale)
                }
                if let loc = resolved {
                    supported = true
                    analyzerAvailable = true
                    let mod = DictationTranscriber(locale: loc, preset: .progressiveLongDictation)
                    let st = await AssetInventory.status(forModules: [mod])
                    installed = (st == .installed)
                    detail = installed
                        ? "macOS 26 SpeechAnalyzer (已就绪 · \(loc.identifier))"
                        : "macOS 26 SpeechAnalyzer (按需准备 · \(loc.identifier))"
                } else {
                    detail = "当前语言将使用系统 SFSpeechRecognizer"
                }
                sem.signal()
            }
            _ = sem.wait(timeout: .now() + 4.0)
        } else {
            let loc = Locale(identifier: localeId.isEmpty ? "zh-CN" : localeId)
            if let rec = SFSpeechRecognizer(locale: loc) {
                supported = rec.isAvailable
                installed = rec.supportsOnDeviceRecognition
            }
        }

        return "{\"available\":\(supported || true),\"speechAnalyzerAvailable\":\(analyzerAvailable),\"installed\":\(installed),\"micAuth\":\"\(micStr)\",\"speechAuth\":\"\(speechStr)\",\"detail\":\"\(jsonEscape(detail))\"}"
    }

    /// Asynchronously warms up Apple SpeechAnalyzer with processLifetime retention so
    /// clicking Start has near-zero cold-start delay.
    func prewarmApple(localeId: String) {
        guard #available(macOS 26.0, *) else { return }
        let normLoc = localeId.isEmpty ? "zh-CN" : localeId
        let shouldRun: Bool = lock.withLock {
            if self.prewarmedLocale == normLoc || self.prewarming || self.isRunning {
                return false
            }
            self.prewarming = true
            return true
        }
        guard shouldRun else { return }

        Task.detached(priority: .utility) {
            defer {
                self.lock.withLock {
                    self.prewarming = false
                }
            }
            let reqLocale = Locale(identifier: normLoc)
            guard let resolved = await DictationTranscriber.supportedLocale(equivalentTo: reqLocale) else {
                return
            }
            _ = try? await AssetInventory.reserve(locale: resolved)
            let mod = DictationTranscriber(locale: resolved, preset: .progressiveLongDictation)
            let st = await AssetInventory.status(forModules: [mod])
            guard st == .installed else { return }

            if let fmt = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: false) {
                let options = SpeechAnalyzer.Options(priority: .userInitiated, modelRetention: .processLifetime)
                let analyzer = SpeechAnalyzer(modules: [mod], options: options)
                try? await analyzer.prepareToAnalyze(in: fmt)
                self.lock.withLock {
                    self.prewarmedLocale = normLoc
                }
            }
        }
    }

    func installAppleAsset(localeId: String, progressCb: RacoonVoiceProgressCb?, userData: UnsafeMutableRawPointer?) -> String? {
        if #available(macOS 26.0, *) {
            let sem = DispatchSemaphore(value: 0)
            let udBox = SendableRawPtr(raw: userData)
            var errMsg: String? = nil
            Task {
                do {
                    let reqLocale = Locale(identifier: localeId.isEmpty ? "zh-CN" : localeId)
                    var resolved = await DictationTranscriber.supportedLocale(equivalentTo: reqLocale)
                    if resolved == nil {
                        resolved = await SpeechTranscriber.supportedLocale(equivalentTo: reqLocale)
                    }
                    guard let loc = resolved else {
                        errMsg = "系统不支持该语言的 SpeechAnalyzer 模型: \(localeId)"
                        sem.signal()
                        return
                    }
                    _ = try? await AssetInventory.reserve(locale: loc)
                    let mod = DictationTranscriber(locale: loc, preset: .progressiveLongDictation)
                    let status = await AssetInventory.status(forModules: [mod])
                    if status == .installed {
                        if let cb = progressCb {
                            "系统端侧语音模型已安装就绪".withCString { cb(1.0, $0, udBox.raw) }
                        }
                        sem.signal()
                        return
                    }
                    if let req = try await AssetInventory.assetInstallationRequest(supporting: [mod]) {
                        let progress = req.progress
                        let obs = progress.observe(\.fractionCompleted, options: [.new]) { p, _ in
                            if let cb = progressCb {
                                let pct = min(0.99, max(0.0, p.fractionCompleted))
                                "正在下载 macOS 系统端侧语音模型…".withCString { cb(pct, $0, udBox.raw) }
                            }
                        }
                        defer { obs.invalidate() }
                        try await req.downloadAndInstall()
                        if let cb = progressCb {
                            "macOS 系统端侧语音模型安装完成".withCString { cb(1.0, $0, udBox.raw) }
                        }
                    }
                } catch {
                    errMsg = "安装系统语音模型失败: \(error.localizedDescription)"
                }
                sem.signal()
            }
            _ = sem.wait(timeout: .now() + 300.0)
            return errMsg
        } else {
            return "当前 macOS 版本低于 26，无需单独安装 SpeechAnalyzer 模型"
        }
    }

    func start(
        mode: Int32,
        localeId: String,
        outPath: String,
        eventCb: RacoonVoiceEventCb?,
        pcmCb: RacoonVoicePcmCb?,
        userData: UnsafeMutableRawPointer?
    ) -> String? {
        // Ensure any previous session is stopped first
        _ = stop()

        // 1. Check / request microphone permission synchronously
        let micStatus = AVCaptureDevice.authorizationStatus(for: .audio)
        if micStatus == .denied || micStatus == .restricted {
            return "未授予麦克风权限，请在「系统设置 → 隐私与安全性 → 麦克风」中允许 Racoon"
        }
        if micStatus == .notDetermined {
            let sem = DispatchSemaphore(value: 0)
            var granted = false
            AVCaptureDevice.requestAccess(for: .audio) { ok in
                granted = ok
                sem.signal()
            }
            _ = sem.wait(timeout: .now() + 60.0)
            if !granted {
                return "麦克风权限被拒绝"
            }
        }

        // 2. Setup AVAudioEngine
        let audioEngine = AVAudioEngine()
        let inputNode = audioEngine.inputNode
        let hwFormat = inputNode.outputFormat(forBus: 0)
        if hwFormat.sampleRate <= 0 || hwFormat.channelCount == 0 {
            return "未检测到可用的麦克风输入设备"
        }

        // 3. Setup output .m4a AAC file (optional if outPath is non-empty)
        var outFile: AVAudioFile? = nil
        if !outPath.isEmpty {
            let url = URL(fileURLWithPath: outPath)
            try? FileManager.default.removeItem(at: url)
            let aacSettings: [String: Any] = [
                AVFormatIDKey: kAudioFormatMPEG4AAC,
                AVSampleRateKey: min(44100.0, hwFormat.sampleRate),
                AVNumberOfChannelsKey: 1,
                AVEncoderBitRateKey: 64000
            ]
            if let f = try? AVAudioFile(forWriting: url, settings: aacSettings, commonFormat: hwFormat.commonFormat, interleaved: hwFormat.isInterleaved) {
                outFile = f
            } else if let f = try? AVAudioFile(forWriting: url, settings: hwFormat.settings) {
                outFile = f
            }
        }

        // 4. Setup 16kHz mono Float32 PCM converter whenever Rust provided pcmCb
        // (used by both Sherpa Paraformer mode AND Apple + SenseVoice hybrid refinement!)
        var sherpaConv: AVAudioConverter? = nil
        var sherpaFmt: AVAudioFormat? = nil
        if pcmCb != nil {
            guard let fmt16k = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 16000, channels: 1, interleaved: false) else {
                return "无法创建 16kHz PCM 音频格式"
            }
            guard let conv = AVAudioConverter(from: hwFormat, to: fmt16k) else {
                return "无法创建麦克风重采样转换器"
            }
            conv.primeMethod = .none
            sherpaFmt = fmt16k
            sherpaConv = conv
        }
        if mode == 1 {
            emitEvent(eventCb, 5, "sherpa_paraformer", userData)
        }

        // 5. Commit running session state & start AVAudioEngine IMMEDIATELY so zero
        // opening syllables are ever clipped while SpeechAnalyzer prepares asynchronously.
        let token: UInt64 = lock.withLock {
            self.sessionToken &+= 1
            self.engine = audioEngine
            self.audioFile = outFile
            self.startTime = Date()
            self.isRunning = true
            self.lastLevelEmit = 0
            self.eventCb = eventCb
            self.pcmCb = pcmCb
            self.userData = userData
            self.pcmConverter = sherpaConv
            self.pcmTargetFormat = sherpaFmt
            return self.sessionToken
        }

        // 6. Mode 0: Prepare SpeechAnalyzer asynchronously with pre-bound AsyncStream
        // (buffers opening frames immediately while prepareToAnalyze runs in ~50-250ms)
        if mode == 0 {
            if #available(macOS 26.0, *) {
                startSpeechAnalyzerAsync(
                    token: token,
                    localeId: localeId,
                    hwFormat: hwFormat,
                    eventCb: eventCb,
                    userData: userData
                )
            } else {
                if let err = startLegacySpeechRecognizer(localeId: localeId, eventCb: eventCb, userData: userData) {
                    _ = stop()
                    return err
                }
            }
        }

        // 7. Install low-latency microphone tap (bufferSize 1024 ≈ 21ms @ 48kHz)
        inputNode.installTap(onBus: 0, bufferSize: 1024, format: hwFormat) { [weak self] buffer, _ in
            guard let self = self, let copy = clonePCMBuffer(buffer) else { return }
            let box = SendablePCMBuffer(buffer: copy)
            self.ioQueue.async {
                self.processAudioBuffer(box.buffer, mode: mode, token: token)
            }
        }

        audioEngine.prepare()
        do {
            try audioEngine.start()
        } catch {
            _ = stop()
            return "启动麦克风录音失败: \(error.localizedDescription)"
        }

        emitEvent(eventCb, 0, "listening", userData)
        return nil
    }

    @available(macOS 26.0, *)
    private func startSpeechAnalyzerAsync(
        token: UInt64,
        localeId: String,
        hwFormat: AVAudioFormat,
        eventCb: RacoonVoiceEventCb?,
        userData: UnsafeMutableRawPointer?
    ) {
        // Standard 16kHz mono Int16 is SpeechAnalyzer's native optimal format on macOS 26.
        // Bind AsyncStream + converter synchronously BEFORE audioEngine.start() so the
        // very first audio frame is already queued for SpeechAnalyzer!
        let targetFormat = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: false) ?? hwFormat
        let conv: AVAudioConverter?
        if targetFormat != hwFormat, let c = AVAudioConverter(from: hwFormat, to: targetFormat) {
            c.primeMethod = .none
            conv = c
        } else {
            conv = nil
        }

        var capturedCont: AsyncStream<AnalyzerInput>.Continuation?
        let inputStream = AsyncStream<AnalyzerInput> { cont in
            capturedCont = cont
        }

        lock.withLock {
            self.analyzerConverter = conv
            self.analyzerTargetFormat = targetFormat
            self.analyzerContinuation = capturedCont
        }

        let udBox = SendableRawPtr(raw: userData)
        let setupTask = Task(priority: .userInitiated) {
            do {
                let reqLocale = Locale(identifier: localeId.isEmpty ? "zh-CN" : localeId)
                let resolved = await DictationTranscriber.supportedLocale(equivalentTo: reqLocale)
                guard let resolvedLocale = resolved else {
                    let stillActive = self.lock.withLock { self.isRunning && self.sessionToken == token }
                    if stillActive {
                        if let err = self.startLegacySpeechRecognizer(localeId: localeId, eventCb: eventCb, userData: udBox.raw) {
                            emitEvent(eventCb, 4, err, udBox.raw)
                        }
                    }
                    return
                }

                _ = try? await AssetInventory.reserve(locale: resolvedLocale)
                let transcriber = DictationTranscriber(locale: resolvedLocale, preset: .progressiveLongDictation)

                let assetStatus = await AssetInventory.status(forModules: [transcriber])
                if assetStatus != .installed {
                    emitEvent(eventCb, 0, "正在准备 macOS 端侧语音模型…", udBox.raw)
                    if let req = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
                        try await req.downloadAndInstall()
                    }
                }

                guard self.lock.withLock({ self.isRunning && self.sessionToken == token }) else {
                    return
                }

                let options = SpeechAnalyzer.Options(priority: .userInitiated, modelRetention: .processLifetime)
                let analyzer = SpeechAnalyzer(modules: [transcriber], options: options)
                try await analyzer.prepareToAnalyze(in: targetFormat)

                guard self.lock.withLock({ self.isRunning && self.sessionToken == token }) else {
                    return
                }

                self.lock.withLock {
                    self.activeAnalyzer = analyzer
                    self.prewarmedLocale = localeId.isEmpty ? "zh-CN" : localeId
                }

                emitEvent(eventCb, 5, "macOS 26 SpeechAnalyzer (\(resolvedLocale.identifier))", udBox.raw)

                let rTask = Task(priority: .userInitiated) {
                    do {
                        for try await res in transcriber.results {
                            let stillActive = self.lock.withLock { self.sessionToken == token }
                            if !stillActive { break }
                            let plain = String(res.text.characters)
                            if res.isFinal {
                                emitEvent(eventCb, 3, plain, udBox.raw)
                            } else {
                                emitEvent(eventCb, 2, plain, udBox.raw)
                            }
                        }
                    } catch {
                        if !Task.isCancelled {
                            emitEvent(eventCb, 4, "语音转写中断: \(error.localizedDescription)", udBox.raw)
                        }
                    }
                }

                self.lock.withLock {
                    self.resultTask = rTask
                }

                try await analyzer.start(inputSequence: inputStream)
            } catch {
                if !Task.isCancelled {
                    let stillActive = self.lock.withLock { self.isRunning && self.sessionToken == token }
                    if stillActive {
                        if let legErr = self.startLegacySpeechRecognizer(localeId: localeId, eventCb: eventCb, userData: udBox.raw) {
                            emitEvent(eventCb, 4, "SpeechAnalyzer 不可用: \(error.localizedDescription) (\(legErr))", udBox.raw)
                        }
                    }
                }
            }
        }

        lock.withLock {
            self.analyzerTask = setupTask
        }
    }

    private func startLegacySpeechRecognizer(
        localeId: String,
        eventCb: RacoonVoiceEventCb?,
        userData: UnsafeMutableRawPointer?
    ) -> String? {
        let auth = SFSpeechRecognizer.authorizationStatus()
        if auth == .denied || auth == .restricted {
            return "未授予系统语音识别权限，请在「系统设置 → 隐私与安全性 → 语音识别」中允许 Racoon"
        }
        if auth == .notDetermined {
            let sem = DispatchSemaphore(value: 0)
            var status: SFSpeechRecognizerAuthorizationStatus = .denied
            SFSpeechRecognizer.requestAuthorization { st in
                status = st
                sem.signal()
            }
            _ = sem.wait(timeout: .now() + 60.0)
            if status != .authorized {
                return "系统语音识别权限被拒绝"
            }
        }

        let loc = Locale(identifier: localeId.isEmpty ? "zh-CN" : localeId)
        guard let recognizer = SFSpeechRecognizer(locale: loc), recognizer.isAvailable else {
            return "系统语音识别服务当前不可用"
        }

        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        if #available(macOS 13.0, *) {
            req.addsPunctuation = true
        }
        if recognizer.supportsOnDeviceRecognition {
            req.requiresOnDeviceRecognition = true
        }

        emitEvent(eventCb, 5, "SFSpeechRecognizer (\(loc.identifier))", userData)

        let task = recognizer.recognitionTask(with: req) { result, error in
            if let r = result {
                let txt = r.bestTranscription.formattedString
                if r.isFinal {
                    emitEvent(eventCb, 3, txt, userData)
                } else {
                    emitEvent(eventCb, 2, txt, userData)
                }
            }
            if let err = error {
                let nsErr = err as NSError
                if nsErr.code != 216 && nsErr.code != 203 && nsErr.code != 1110 {
                    emitEvent(eventCb, 4, err.localizedDescription, userData)
                }
            }
        }

        lock.withLock {
            self.legacyRecognizer = recognizer
            self.legacyRequest = req
            self.legacyTask = task
        }
        return nil
    }

    /// Runs serially on `ioQueue` (off the CoreAudio realtime thread).
    private func processAudioBuffer(_ buffer: AVAudioPCMBuffer, mode: Int32, token: UInt64) {
        let state = lock.withLock { () -> (Bool, AVAudioFile?, RacoonVoiceEventCb?, RacoonVoicePcmCb?, UnsafeMutableRawPointer?, AVAudioConverter?, AVAudioFormat?, AVAudioConverter?, AVAudioFormat?, Any?, SFSpeechAudioBufferRecognitionRequest?, Bool) in
            guard self.isRunning && self.sessionToken == token else {
                return (false, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil, false)
            }
            let nowTs = Date().timeIntervalSinceReferenceDate
            let shouldEmitLevel = (nowTs - self.lastLevelEmit) >= 0.07
            if shouldEmitLevel {
                self.lastLevelEmit = nowTs
            }
            return (
                true,
                self.audioFile,
                self.eventCb,
                self.pcmCb,
                self.userData,
                self.pcmConverter,
                self.pcmTargetFormat,
                self.analyzerConverter,
                self.analyzerTargetFormat,
                self.analyzerContinuation,
                self.legacyRequest,
                shouldEmitLevel
            )
        }

        let (running, outFile, evCb, pCb, ud, pcmConv, pcmFmt, anaConv, anaFmt, anaCont, legReq, shouldEmitLevel) = state
        guard running else { return }

        // 1. Feed ASR stream FIRST for minimum latency!
        if mode == 0 {
            if #available(macOS 26.0, *), let cont = anaCont as? AsyncStream<AnalyzerInput>.Continuation {
                if let conv = anaConv, let dstFmt = anaFmt {
                    let ratio = dstFmt.sampleRate / buffer.format.sampleRate
                    let outCap = max(1, AVAudioFrameCount(ceil(Double(buffer.frameLength) * ratio)))
                    if let outBuf = AVAudioPCMBuffer(pcmFormat: dstFmt, frameCapacity: outCap) {
                        var error: NSError? = nil
                        var supplied = false
                        conv.convert(to: outBuf, error: &error) { _, outStatus in
                            if supplied {
                                outStatus.pointee = .noDataNow
                                return nil
                            }
                            supplied = true
                            outStatus.pointee = .haveData
                            return buffer
                        }
                        if error == nil, outBuf.frameLength > 0 {
                            cont.yield(AnalyzerInput(buffer: outBuf))
                        }
                    }
                } else {
                    cont.yield(AnalyzerInput(buffer: buffer))
                }
            } else if let req = legReq {
                req.append(buffer)
            }
        }

        // 2. Feed 16kHz Float32 PCM whenever Rust requested it (Sherpa streaming OR SenseVoice hybrid refiner)
        if let conv = pcmConv, let dstFmt = pcmFmt, let cb = pCb {
            let ratio = dstFmt.sampleRate / buffer.format.sampleRate
            let outCap = max(1, AVAudioFrameCount(ceil(Double(buffer.frameLength) * ratio)))
            if let outBuf = AVAudioPCMBuffer(pcmFormat: dstFmt, frameCapacity: outCap) {
                var error: NSError? = nil
                var supplied = false
                conv.convert(to: outBuf, error: &error) { _, outStatus in
                    if supplied {
                        outStatus.pointee = .noDataNow
                        return nil
                    }
                    supplied = true
                    outStatus.pointee = .haveData
                    return buffer
                }
                if error == nil, outBuf.frameLength > 0, let ptr = outBuf.floatChannelData?[0] {
                    cb(ptr, Int32(outBuf.frameLength), ud)
                }
            }
        }

        // 3. Write .m4a AAC file (off realtime thread)
        if let f = outFile {
            try? f.write(from: buffer)
        }

        // 4. Compute & emit RMS meter (~14Hz)
        if shouldEmitLevel, let chData = buffer.floatChannelData?[0], buffer.frameLength > 0 {
            let count = Int(buffer.frameLength)
            var sum: Float = 0
            let step = max(1, count / 128)
            var samples = 0
            var i = 0
            while i < count {
                let v = chData[i]
                sum += v * v
                samples += 1
                i += step
            }
            let rms = sqrt(sum / Float(max(1, samples)))
            let norm = min(1.0, max(0.0, (log10(max(rms, 1e-5)) + 3.2) / 2.6))
            emitEvent(evCb, 1, String(format: "%.3f", norm), ud)
        }
    }

    func stop() -> Int64 {
        let state = lock.withLock { () -> (Bool, AVAudioEngine?, Date?, Any?, Any?, Task<Void, Never>?, Task<Void, Never>?, SFSpeechAudioBufferRecognitionRequest?, SFSpeechRecognitionTask?) in
            let wasRunning = self.isRunning
            self.isRunning = false
            let eng = self.engine
            self.engine = nil
            let started = self.startTime
            self.startTime = nil
            let cont = self.analyzerContinuation
            self.analyzerContinuation = nil
            let analyzer = self.activeAnalyzer
            self.activeAnalyzer = nil
            let aTask = self.analyzerTask
            self.analyzerTask = nil
            let rTask = self.resultTask
            self.resultTask = nil
            let legReq = self.legacyRequest
            self.legacyRequest = nil
            let legTask = self.legacyTask
            self.legacyTask = nil
            self.legacyRecognizer = nil
            self.pcmConverter = nil
            self.pcmTargetFormat = nil
            self.analyzerConverter = nil
            self.analyzerTargetFormat = nil
            return (wasRunning, eng, started, cont, analyzer, aTask, rTask, legReq, legTask)
        }

        let (wasRunning, eng, started, cont, analyzer, aTask, rTask, legReq, legTask) = state

        if let e = eng {
            e.inputNode.removeTap(onBus: 0)
            e.stop()
        }

        // Drain any pending audio callbacks on ioQueue before flushing file & callbacks
        ioQueue.sync {}

        lock.withLock {
            self.audioFile = nil
        }

        // Gracefully finalize SpeechAnalyzer so trailing words flush
        if #available(macOS 26.0, *) {
            if let c = cont as? AsyncStream<AnalyzerInput>.Continuation {
                c.finish()
            }
            if let ana = analyzer as? SpeechAnalyzer {
                let sem = DispatchSemaphore(value: 0)
                Task {
                    try? await ana.finalizeAndFinishThroughEndOfInput()
                    sem.signal()
                }
                _ = sem.wait(timeout: .now() + 0.6)
            }
        }
        aTask?.cancel()
        rTask?.cancel()

        if let req = legReq {
            req.endAudio()
        }
        if let t = legTask {
            if wasRunning {
                Thread.sleep(forTimeInterval: 0.2)
            }
            t.finish()
            t.cancel()
        }

        lock.withLock {
            self.eventCb = nil
            self.pcmCb = nil
            self.userData = nil
        }

        if let s = started {
            return Int64(max(0, Date().timeIntervalSince(s) * 1000.0))
        }
        return 0
    }
}

// MARK: - C-ABI Entry Points

@_cdecl("racoon_voice_check_apple_status")
public func racoon_voice_check_apple_status(_ localePtr: UnsafePointer<CChar>?) -> UnsafeMutablePointer<CChar> {
    let localeId = localePtr.map { String(cString: $0) } ?? "zh-CN"
    let json = VoiceCaptureController.shared.checkAppleStatus(localeId: localeId)
    return allocCString(json)
}

@_cdecl("racoon_voice_prewarm_apple")
public func racoon_voice_prewarm_apple(_ localePtr: UnsafePointer<CChar>?) {
    let localeId = localePtr.map { String(cString: $0) } ?? "zh-CN"
    VoiceCaptureController.shared.prewarmApple(localeId: localeId)
}

@_cdecl("racoon_voice_install_apple_asset")
public func racoon_voice_install_apple_asset(
    _ localePtr: UnsafePointer<CChar>?,
    _ progressCb: RacoonVoiceProgressCb?,
    _ userData: UnsafeMutableRawPointer?
) -> UnsafeMutablePointer<CChar>? {
    let localeId = localePtr.map { String(cString: $0) } ?? "zh-CN"
    if let err = VoiceCaptureController.shared.installAppleAsset(localeId: localeId, progressCb: progressCb, userData: userData) {
        return allocCString(err)
    }
    return nil
}

@_cdecl("racoon_voice_start")
public func racoon_voice_start(
    _ mode: Int32,
    _ localePtr: UnsafePointer<CChar>?,
    _ outPathPtr: UnsafePointer<CChar>?,
    _ eventCb: RacoonVoiceEventCb?,
    _ pcmCb: RacoonVoicePcmCb?,
    _ userData: UnsafeMutableRawPointer?
) -> UnsafeMutablePointer<CChar>? {
    let localeId = localePtr.map { String(cString: $0) } ?? "zh-CN"
    let outPath = outPathPtr.map { String(cString: $0) } ?? ""
    if let err = VoiceCaptureController.shared.start(
        mode: mode,
        localeId: localeId,
        outPath: outPath,
        eventCb: eventCb,
        pcmCb: pcmCb,
        userData: userData
    ) {
        return allocCString(err)
    }
    return nil
}

@_cdecl("racoon_voice_stop")
public func racoon_voice_stop() -> Int64 {
    return VoiceCaptureController.shared.stop()
}
