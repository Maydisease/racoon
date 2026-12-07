import AppKit
import CoreMedia
import ScreenCaptureKit
import WebKit

func option(_ name: String, _ fallback: String) -> String {
    let args = CommandLine.arguments
    guard let index = args.firstIndex(of: "--" + name), index + 1 < args.count else { return fallback }
    return args[index + 1]
}

func hostSeconds() -> Double { CMClockGetTime(CMClockGetHostTimeClock()).seconds }

func displayRefreshPreference(_ preferences: WKPreferences) -> NSObject? {
    let features = NSSelectorFromString("_features")
    let key = NSSelectorFromString("key")
    guard WKPreferences.responds(to: features),
          preferences.responds(to: NSSelectorFromString("_isEnabledForFeature:")),
          preferences.responds(to: NSSelectorFromString("_setEnabled:forFeature:")),
          let list = WKPreferences.perform(features)?.takeUnretainedValue() as? [NSObject] else { return nil }
    return list.first {
        $0.responds(to: key) &&
        $0.perform(key)?.takeUnretainedValue() as? String == "PreferPageRenderingUpdatesNear60FPSEnabled"
    }
}

struct FrameStats: Codable {
    let frames: Int
    let fps: Double
    let p95Ms: Double
    let maxMs: Double
    let over20Ms: Int
    let over33Ms: Int
}

func stats(_ times: [Double]) -> FrameStats {
    let intervals = zip(times, times.dropFirst()).map { ($1 - $0) * 1_000 }.sorted()
    guard let max = intervals.last, let first = times.first, let last = times.last, last > first else {
        return FrameStats(frames: times.count, fps: 0, p95Ms: 0, maxMs: 0, over20Ms: 0, over33Ms: 0)
    }
    return FrameStats(
        frames: times.count, fps: Double(intervals.count) / (last - first),
        p95Ms: intervals[Int(ceil(Double(intervals.count) * 0.95)) - 1], maxMs: max,
        over20Ms: intervals.filter { $0 > 20 }.count, over33Ms: intervals.filter { $0 > 33.6 }.count
    )
}

final class WindowFrames: NSObject, SCStreamOutput {
    struct Frame {
        let time: Double
        let pixels: UInt64
        let coloredPixels: UInt64
    }

    let queue = DispatchQueue(label: "whiteboard.pan.frames", qos: .userInitiated)
    private var frames: [Frame] = []

    func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .screen,
              let attachments = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false)
                  as? [[SCStreamFrameInfo: Any]],
              attachments.first?[.status] as? Int == SCFrameStatus.complete.rawValue,
              let buffer = sample.imageBuffer else { return }

        CVPixelBufferLockBaseAddress(buffer, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
        guard let base = CVPixelBufferGetBaseAddress(buffer)?.assumingMemoryBound(to: UInt8.self) else { return }
        let width = CVPixelBufferGetWidth(buffer)
        let height = CVPixelBufferGetHeight(buffer)
        let stride = CVPixelBufferGetBytesPerRow(buffer)
        var pixels: UInt64 = 0
        var coloredPixels: UInt64 = 0
        // Exclude the stationary toolbars. Sample enough pixels to resolve both grid and moving cards.
        for y in Swift.stride(from: height / 8, to: height * 7 / 8, by: 5) {
            for x in Swift.stride(from: width / 10, to: width * 9 / 10, by: 5) {
                let offset = y * stride + x * 4
                let b = Int(base[offset]), g = Int(base[offset + 1]), r = Int(base[offset + 2])
                let rgb = UInt64(b | (g << 8) | (r << 16))
                pixels = (pixels &* 1_099_511_628_211) ^ rgb
                let colored = max(r, g, b) - min(r, g, b) > 42
                coloredPixels = (coloredPixels &* 1_099_511_628_211) ^ (colored ? rgb : 0)
            }
        }
        frames.append(Frame(time: sample.presentationTimeStamp.seconds, pixels: pixels, coloredPixels: coloredPixels))
    }

    func measurements(from: Double, to: Double) -> [String: FrameStats] {
        queue.sync {
            let active = frames.filter { from...to ~= $0.time }
            let changed = zip(active, active.dropFirst()).filter { $0.pixels != $1.pixels }.map { $1.time }
            let cards = zip(active, active.dropFirst()).filter { $0.coloredPixels != $1.coloredPixels }.map { $1.time }
            frames.removeAll(keepingCapacity: true)
            return ["capture": stats(active.map(\.time)), "motion": stats(changed), "cards": stats(cards)]
        }
    }
}

let fixtureScript = #"""
(() => {
  const fixture = '__FIXTURE__';
  const nodes = [];
  function shape(x, y, width, height, fill, text) {
    nodes.push({
      id: 'shape-' + nodes.length, type: 'shape', x, y, width, height, zIndex: nodes.length,
      data: {shape: 'rounded', fill, text, stroke: 'transparent', strokeWidth: 0,
        strokeStyle: 'solid', fontSize: 14, textColor: '#fff', textAlign: 'center', verticalAlign: 'middle'}
    });
  }
  if (fixture === 'diagram') {
    for (let i = 0; i < 4; i++) {
      shape(i * 170, 0, 156, 58, '#008f00', ['应用注册', '数据库注册与映射', '工具能力 API', '模型底层 API'][i]);
      shape(i * 135, 73, 121, 58, '#ff9733', i === 3 ? 'Custom\nAgent' : 'Common\nAgent');
    }
    for (let i = 0; i < 3; i++) shape(i * 180, 145, 166, 95, '#4d9de0', ['大白智问', '自定义流程编排', '业务处理'][i]);
    shape(0, 254, 526, 114, '#c32f8d', '模型基座');
    shape(542, 73, 160, 295, '#ffda55', '');
    for (let i = 0; i < 3; i++) shape(553, 85 + 91 * i, 134, 78, '#080808', ['Sandbox', 'RAG Search', 'Common Tools'][i]);
  } else {
    const colors = ['#429ce3', '#159c63', '#f19934', '#c047a2', '#9e6ce2'];
    for (let y = -12; y < 13; y++) {
      for (let x = -20; x < 20; x++) {
        const idx = (y + 12) * 40 + x + 20;
        if (idx % 5 === 2) {
          nodes.push({id: 'sticky-' + idx, type: 'sticky', x: x * 225, y: y * 154, width: 176, height: 108,
            zIndex: idx, data: {title: '便签 ' + idx, text: '说明文字\n第二行', color: 'sky'}});
        } else {
          shape(x * 225, y * 154, 176, 108, colors[idx % colors.length], '节点 ' + idx);
        }
      }
    }
  }
  const zoom = fixture === 'overview' ? 0.30 : 0.84;
  const diagram = fixture === 'diagram';
  const viewport = {x: diagram ? Math.round(innerWidth * 0.34) : Math.round(innerWidth * 0.48),
    y: diagram ? Math.round(innerHeight * 0.35) : Math.round(innerHeight * 0.48), zoom};
  const record = {id: 'bench-board', kind: 'normal', title: fixture === 'diagram' ? '架构图性能测试' : '密集看板性能测试',
    pinned: false, node_count: nodes.length, thumbnail: '', created_at: Date.now(), updated_at: Date.now(),
    viewport_json: JSON.stringify(viewport),
    doc_json: JSON.stringify({version: 1, nodes, edges: [], strokes: [], settings: {showGrid: true}})};
  let eventId = 0;
  const legacySuccess = JSON.stringify({code: 1, message: '', data: []});
  window.__TAURI_METADATA__ = {__windows: [{label: 'MAIN'}], __currentWindow: {label: 'MAIN'}};
  window.__TAURI_IPC__ = ({cmd, callback, ...args}) => {
    if (cmd === 'whiteboard_set_display_refresh') {
      window.webkit.messageHandlers.displayRefresh.postMessage(Boolean(args.active)).then(
        () => window['_' + callback]?.(null),
        error => window['_' + args.error]?.(String(error)),
      );
      return;
    }
    let result = legacySuccess;
    if (cmd === 'tauri') result = ++eventId;
    else if (cmd === 'whiteboard_list') result = [record];
    else if (cmd === 'whiteboard_get') result = record;
    else if (cmd === 'whiteboard_save') result = {...record, viewport_json: args.viewport_json};
    else if (cmd === 'whiteboard_index_missing_ocr') result = {scanned: 0, indexed: 0};
    else if (cmd === 'whiteboard_migrate_flowcharts') result = {migratedCount: 0};
    queueMicrotask(() => window['_' + callback]?.(result));
  };
  function probe() {
    const stage = document.querySelector('.wb-stage');
    if (!stage) return null;
    const {x, y, width, height} = stage.getBoundingClientRect();
    return {
      x: x + width * 0.55, y: y + height * 0.52, width, height, dpr: devicePixelRatio,
      nodes: nodes.length, domNodes: stage.querySelectorAll('.wb-node').length,
      transform: stage.querySelector('.wb-world').style.transform,
    };
  }
  window.panBench = {probe, frames: [], events: [], active: false, raf: 0};
  window.panBench.begin = () => {
    const state = window.panBench;
    state.frames = [];
    state.events = [];
    state.active = true;
    const tick = (time) => {
      state.frames.push(time / 1000);
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
    return probe();
  };
  window.panBench.end = () => {
    const state = window.panBench;
    cancelAnimationFrame(state.raf);
    state.active = false;
    return {frames: state.frames, events: state.events, probe: probe()};
  };
  window.addEventListener('wheel', (event) => {
    if (window.panBench.active) window.panBench.events.push([event.deltaX, event.deltaY]);
  }, {capture: true, passive: true});
})();
"""#

struct ScenarioResult: Codable {
    let mode: String
    let repeatNumber: Int
    let sentEvents: Int
    let wheelEvents: Int
    let wheelDeltaX: Double
    let wheelDeltaY: Double
    let seconds: Double
    let capture: [String: FrameStats]
    let raf: FrameStats
    let startTransform: String
    let endTransform: String
}

@MainActor
final class PanBench: NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var previousRefreshPreference: ObjCBool?

    func applicationDidFinishLaunching(_ notification: Notification) {
        Task {
            do { try await run() }
            catch {
                FileHandle.standardError.write(Data("Benchmark error: \(error)\n".utf8))
                exit(1)
            }
        }
    }


    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        guard let active = message.body as? Bool else {
            replyHandler(nil, "Expected refresh preference request")
            return
        }
        let preferences = webView.configuration.preferences
        if active != (previousRefreshPreference != nil), let feature = displayRefreshPreference(preferences) {
            let getter = NSSelectorFromString("_isEnabledForFeature:")
            let setter = NSSelectorFromString("_setEnabled:forFeature:")
            typealias Get = @convention(c) (AnyObject, Selector, AnyObject) -> ObjCBool
            typealias Set = @convention(c) (AnyObject, Selector, ObjCBool, AnyObject) -> Void
            let set = unsafeBitCast(preferences.method(for: setter), to: Set.self)
            if active {
                let get = unsafeBitCast(preferences.method(for: getter), to: Get.self)
                previousRefreshPreference = get(preferences, getter, feature)
                set(preferences, setter, false, feature)
            } else if let previous = previousRefreshPreference {
                set(preferences, setter, previous, feature)
                previousRefreshPreference = nil
            }
        }
        replyHandler(NSNull(), nil)
    }

    private func pause(_ seconds: Double) async throws {
        try await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000))
    }

    private func eval(_ script: String) async throws -> Any? { try await webView.evaluateJavaScript(script) }

    private func run() async throws {
        let chosenScreen = option("screen", "builtin")
        let fixture = option("fixture", "diagram")
        guard ["diagram", "dense", "overview"].contains(fixture), ["builtin", "external"].contains(chosenScreen) else {
            fail("Use --screen builtin|external and --fixture diagram|dense|overview")
        }
        let repeats = Int(option("runs", "3")) ?? 3
        let inputHz = Double(option("input-hz", "120")) ?? 120
        let duration = Double(option("seconds", "3")) ?? 3
        guard repeats > 0, inputHz.isFinite, inputHz >= 30, inputHz <= 240,
              duration.isFinite, duration >= 1, duration <= 15 else {
            fail("Use positive --runs, --input-hz 30...240 and --seconds 1...15")
        }
        let found = NSScreen.screens.first { screen in
            let id = (screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? 0
            return (CGDisplayIsBuiltin(id) != 0) == (chosenScreen == "builtin")
        }
        guard let screen = found else { fail("Requested screen is unavailable") }
        let visible = screen.visibleFrame
        let height = Double(option("height", "")) ?? Double(visible.height)
        guard height.isFinite && height >= 600 && height <= Double(visible.height) else {
            fail("Use --height in screen points within the visible area")
        }
        let frame = NSRect(x: visible.minX, y: visible.maxY - height, width: visible.width, height: height)
        let conf = WKWebViewConfiguration()
        conf.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "displayRefresh")
        conf.websiteDataStore = .nonPersistent()
        conf.userContentController.addUserScript(WKUserScript(
            source: fixtureScript.replacingOccurrences(of: "__FIXTURE__", with: fixture),
            injectionTime: .atDocumentStart, forMainFrameOnly: true
        ))
        window = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .fullSizeContentView],
                          backing: .buffered, defer: false, screen: screen)
        window.title = "Racoon Whiteboard Performance"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.setFrame(frame, display: true)
        webView = WKWebView(frame: window.contentView!.bounds, configuration: conf)
        webView.autoresizingMask = [.width, .height]
        window.contentView!.addSubview(webView)
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(webView)
        NSApp.activate(ignoringOtherApps: true)

        let base = option("url", "http://127.0.0.1:49382")
        webView.load(URLRequest(url: URL(string: base + "/#/whiteboard")!))
        for _ in 0..<200 {
            if (try? await eval("(() => { const card = document.querySelector('.wb-card'); if (!card) return false; card.click(); return true; })()")) as? Bool == true { break }
            if (try? await eval("Boolean(document.querySelector('.wb-stage'))")) as? Bool == true { break }
            try await pause(0.1)
        }
        try await pause(1.3)
        guard let probe = try await eval("window.panBench.probe()") as? [String: Any],
              let x = probe["x"] as? Double, let y = probe["y"] as? Double else {
            fail("Whiteboard fixture did not render")
        }
        if option("snapshot", "") != "" { try captureStill() }

        let capture = WindowFrames()
        let stream: SCStream?
        if option("capture", "yes") == "yes" {
            let available = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
            guard let target = available.windows.first(where: { $0.windowID == CGWindowID(window.windowNumber) }) else {
                fail("ScreenCaptureKit could not find the benchmark window")
            }
            let config = SCStreamConfiguration()
            config.width = 1024
            config.height = Int(1024 * window.frame.height / window.frame.width)
            config.pixelFormat = kCVPixelFormatType_32BGRA
            config.minimumFrameInterval = CMTime(value: 1, timescale: Int32(screen.maximumFramesPerSecond))
            config.queueDepth = 5
            config.showsCursor = false
            let windowStream = SCStream(filter: SCContentFilter(desktopIndependentWindow: target),
                                        configuration: config, delegate: nil)
            try windowStream.addStreamOutput(capture, type: .screen, sampleHandlerQueue: capture.queue)
            try await windowStream.startCapture()
            stream = windowStream
        } else {
            stream = nil
        }

        var results: [ScenarioResult] = []
        for repeatNumber in 1...repeats {
            for mode in ["slow", "fast"] {
                try await pause(0.65)
                let startProbe = try await eval("window.panBench.begin()") as? [String: Any]
                let events = Int((inputHz * duration / 2).rounded()) * 2
                let speed = mode == "slow" ? (4, 2, 0.75) : (fixture == "diagram" ? (22, 11, 0.25) : (44, 18, 0.5))
                let time = hostSeconds()
                for index in 0..<events {
                    let sign: Int32 = (index / max(1, Int((inputHz * speed.2).rounded()))) % 2 == 0 ? 1 : -1
                    sendScroll(x: x, y: y, dx: Int32(speed.0) * sign, dy: Int32(speed.1) * sign)
                    let next = time + Double(index + 1) / inputHz
                    try await pause(max(0, next - hostSeconds()))
                }
                let stopTime = hostSeconds()
                let end = try await eval("window.panBench.end()") as? [String: Any]
                let received = end?["events"] as? [[Double]] ?? []
                guard received.count > 10 else { fail("Native wheel events did not reach the whiteboard") }
                let endProbe = end?["probe"] as? [String: Any]
                try await pause(0.16)
                results.append(ScenarioResult(
                    mode: mode, repeatNumber: repeatNumber, sentEvents: events, wheelEvents: received.count,
                    wheelDeltaX: received.reduce(0) { $0 + abs($1[0]) },
                    wheelDeltaY: received.reduce(0) { $0 + abs($1[1]) },
                    seconds: stopTime - time,
                    capture: capture.measurements(from: time + 0.18, to: stopTime - 0.08),
                    raf: stats(end?["frames"] as? [Double] ?? []),
                    startTransform: startProbe?["transform"] as? String ?? "",
                    endTransform: endProbe?["transform"] as? String ?? ""
                ))
            }
        }
        if let stream { try await stream.stopCapture() }
        let frames = try JSONSerialization.jsonObject(with: JSONEncoder().encode(results))
        let report: [String: Any] = [
            "fixture": fixture, "screen": screen.localizedName, "scale": Double(screen.backingScaleFactor),
            "screenMaxHz": screen.maximumFramesPerSecond, "windowSize": [window.frame.width, window.frame.height],
            "inputHz": inputHz, "displayRefresh": previousRefreshPreference != nil, "probe": probe, "scenarios": frames,
        ]
        let json = try JSONSerialization.data(withJSONObject: report, options: [.prettyPrinted, .sortedKeys])
        print(String(decoding: json, as: UTF8.self))
        exit(0)
    }

    private func sendScroll(x: Double, y: Double, dx: Int32, dy: Int32) {
        // Dispatch directly to this WKWebView. Encode its local coordinates in the
        // CGEvent before converting it to an NSEvent with no associated window.
        let local = NSPoint(x: x, y: webView.isFlipped ? y : webView.bounds.height - y)
        let point = webView.convert(local, to: nil)
        guard let event = CGEvent(scrollWheelEvent2Source: nil, units: .pixel,
                                  wheelCount: 2, wheel1: dy, wheel2: dx, wheel3: 0) else { return }
        event.location = CGPoint(x: point.x, y: NSScreen.screens[0].frame.maxY - point.y)
        if let native = NSEvent(cgEvent: event) { webView.scrollWheel(with: native) }
    }

    private func captureStill() throws {
        typealias CreateImage = @convention(c) (CGRect, UInt32, UInt32, UInt32) -> Unmanaged<CGImage>?
        guard let symbol = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGWindowListCreateImage"),
              let image = unsafeBitCast(symbol, to: CreateImage.self)(
                .null, 1 << 3, UInt32(window.windowNumber), 1 | (1 << 3)
              )?.takeRetainedValue(),
              let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]) else {
            fail("WindowServer screenshot failed")
        }
        try png.write(to: URL(fileURLWithPath: option("snapshot", "")))
    }

    private func fail(_ message: String) -> Never {
        FileHandle.standardError.write(Data((message + "\n").utf8))
        exit(1)
    }
}

MainActor.assumeIsolated {
    let app = NSApplication.shared
    let bench = PanBench()
    app.setActivationPolicy(.regular)
    app.delegate = bench
    app.run()
}
