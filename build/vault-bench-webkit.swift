import Cocoa
import WebKit

func option(_ name: String, _ fallback: String) -> String {
    let arguments = CommandLine.arguments
    guard let index = arguments.firstIndex(of: "--" + name), index + 1 < arguments.count else { return fallback }
    return arguments[index + 1]
}

let bootstrap = #"""
(() => {
  const count = __ITEMS__, now = Date.now();
  const names = ['GitHub', '阿里云控制台', 'Hotmail', '招商银行', 'Notion', 'Figma', 'Slack', '微信', 'Stripe', 'AWS'];
  const items = Array.from({length: count}, (_, n) => ({
    id: 'b' + n, title: names[n % 10] + ' ' + (n + 1), username: n % 9 === 0 ? '' : 'user' + n + '@example.com', host: 'site' + n + '.example.com',
    urls: n % 7 === 0 ? [] : ['https://site' + n + '.example.com/login' + (n % 3 === 0 ? '/a/long/path/that/wraps/onto/the/next/line?id=' + n : '')],
    fields: n % 4 === 0 ? [{label: 'PIN', value: null, hidden: true}, {label: '套餐', value: n % 8 === 0 ? 'Pro 年付' : 'Free', hidden: false}] : n % 11 === 0 ? [{label: '手机', value: '+44 7563 868 576', hidden: false}] : [],
    tags: [n % 2 ? '工作' : '个人'], favorite: n % 17 === 0, has_password: n % 13 !== 0, has_totp: n % 5 === 0,
    created_at: now, updated_at: now, deleted_at: null,
  }));
  let layout = [];
  const commands = {
    note_store_get_note_summaries: () => [],
    bookmark_get_board: () => ({spaces: [], categories: [], items: []}),
    vault_status: () => ({initialized: true, unlocked: true, has_recovery: true, auto_lock_secs: 300, clipboard_clear_secs: 30, retry_after_secs: 0}),
    vault_touch: () => null,
    vault_list: () => items,
    vault_get_layout: () => layout,
    vault_set_layout: ({entries}) => { layout = entries; return null; },
    vault_reveal: ({field}) => field === 'totp' ? '492817' : field === 'password' ? 'Xy7#pQ2!mN9$kL4@zR8&' : 'secret-' + field,
    vault_copy: () => ({clear_after_secs: 30}),
  };
  const native = window.webkit.messageHandlers.bench;
  let eventId = 0;
  window.__TAURI_METADATA__ = {__windows: [{label: 'MAIN'}], __currentWindow: {label: 'MAIN'}};
  const bridge = __BRIDGE__;
  const bridgeFetch = window.fetch.bind(window);
  window.__TAURI_IPC__ = (message) => {
    const {cmd, callback, error, ...args} = message;
    if (bridge && cmd !== 'tauri') {
      bridgeFetch(bridge, {method: 'POST', body: JSON.stringify({cmd, args})})
        .then((response) => response.json())
        .then((reply) => 'ok' in reply ? window['_' + callback]?.(reply.ok) : window['_' + error]?.(reply.err), (reason) => window['_' + error]?.(String(reason)));
      return;
    }
    Promise.resolve()
      .then(() => cmd === 'tauri' ? ++eventId : cmd in commands ? commands[cmd](args) : JSON.stringify({code: 1, message: '', data: []}))
      .then((result) => window['_' + callback]?.(result), (reason) => window['_' + error]?.(reason));
  };
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = String(input);
    if (url.startsWith('http://127.0.0.1:47811/request')) {
      return Promise.resolve(__RUN__ ? new Response(JSON.stringify({scenarios: __SCENARIOS__})) : new Response('', {status: 404}));
    }
    if (url.startsWith('http://127.0.0.1:47811/result')) {
      native.postMessage({type: 'result', body: init.body});
      return Promise.resolve(new Response('ok'));
    }
    return realFetch(input, init);
  };
  window.addEventListener('error', (event) => native.postMessage({type: 'log', body: String(event.message)}));
})();
"""#

final class Harness: NSObject, NSApplicationDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var webView: WKWebView!

    func applicationDidFinishLaunching(_ notification: Notification) {
        let scale = CGFloat(Double(option("scale", "1")) ?? 1)
        guard let screen = NSScreen.screens.first(where: { $0.backingScaleFactor == scale }) else {
            print("{\"error\":\"no screen with scale \(scale)\"}")
            exit(3)
        }
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        let source = bootstrap
            .replacingOccurrences(of: "__ITEMS__", with: option("items", "100000"))
            .replacingOccurrences(of: "__SCENARIOS__", with: option("scenarios", "null"))
            .replacingOccurrences(of: "__BRIDGE__", with: option("bridge", "").isEmpty ? "null" : "'\(option("bridge", ""))'")
            .replacingOccurrences(of: "__RUN__", with: option("snapshot", "").isEmpty ? "true" : "false")
        configuration.userContentController.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        configuration.userContentController.add(self, name: "bench")

        var frame = screen.visibleFrame
        if let width = Double(option("width", "")), let height = Double(option("height", "")) {
            frame = NSRect(x: frame.minX, y: frame.maxY - height, width: width, height: height)
        }
        window = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        window.title = "Vault canvas benchmark (closes by itself)"
        window.setFrame(frame, display: true)
        webView = WKWebView(frame: window.contentView!.bounds, configuration: configuration)
        webView.autoresizingMask = [.width, .height]
        window.contentView!.addSubview(webView)
        if option("focus", "1") == "1" {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        } else {
            window.orderFrontRegardless()
        }
        webView.load(URLRequest(url: URL(string: option("url", "http://localhost:4200/#/vault"))!))
        let snapshot = option("snapshot", "")
        if !snapshot.isEmpty {
            self.whenReady {
                if !option("scroll", "").isEmpty {
                    self.scroll(option("scroll", ""))
                }
                if !option("pinch", "").isEmpty {
                    self.pinch(option("pinch", ""))
                }
                self.webView.evaluateJavaScript(option("eval", "0")) { result, error in
                    if let text = result as? String {
                        print(text)
                    } else if let error = error {
                        FileHandle.standardError.write(Data("\(error)\n".utf8))
                    }
                    DispatchQueue.main.asyncAfter(deadline: .now() + (Double(option("wait", "1.5")) ?? 1.5)) {
                        self.webView.evaluateJavaScript(option("probe", "''")) { result, error in
                            if let text = result as? String, !text.isEmpty {
                                print(text)
                            } else if let error = error {
                                FileHandle.standardError.write(Data("\(error)\n".utf8))
                            }
                        }
                        if !option("capture", "").isEmpty {
                            self.capture(to: option("capture", ""))
                        }
                        self.webView.takeSnapshot(with: nil) { image, _ in
                            if let tiff = image?.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff), let png = bitmap.representation(using: .png, properties: [:]) {
                                try? png.write(to: URL(fileURLWithPath: snapshot))
                            }
                            exit(0)
                        }
                    }
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + (Double(option("timeout", "120")) ?? 120)) {
            print("{\"error\":\"timeout\"}")
            exit(2)
        }
    }

    // Optional readiness predicate for UI suites. Plain benchmark runs keep their original delay.
    private func whenReady(_ start: @escaping () -> Void) {
        let predicate = option("ready", "")
        let schedule = {
            DispatchQueue.main.asyncAfter(deadline: .now() + (Double(option("delay", "5")) ?? 5), execute: start)
        }
        if predicate.isEmpty {
            schedule()
            return
        }
        // The harness-wide timeout bounds polling even if navigation never completes.
        webView.evaluateJavaScript(predicate) { value, _ in
            if value as? Bool == true {
                schedule()
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { self.whenReady(start) }
            }
        }
    }

    // Feeds native scroll events into WKWebView the way a trackpad two-finger swipe arrives ("dx,dy,steps,x,y" in page coordinates).
    // The event has no window, so AppKit reports its location in screen space and WebKit reads that as window space:
    // placing the CGEvent at the window-relative point makes the page see the intended clientX/clientY.
    private func scroll(_ spec: String) {
        let parts = spec.split(separator: ",").compactMap { Double($0) }
        guard parts.count == 5 else { return }
        let (dx, dy, steps) = (Int32(parts[0]), Int32(parts[1]), Int(parts[2]))
        let inView = NSPoint(x: parts[3], y: webView.isFlipped ? parts[4] : Double(webView.bounds.height) - parts[4])
        let inWindow = webView.convert(inView, to: nil)
        for step in 0..<steps {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3 + Double(step) * 0.016) {
                guard let event = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: dy, wheel2: dx, wheel3: 0) else { return }
                event.location = CGPoint(x: inWindow.x, y: NSScreen.screens[0].frame.height - inWindow.y)
                if let native = NSEvent(cgEvent: event) {
                    self.webView.scrollWheel(with: native)
                }
            }
        }
    }

    // Feeds a native trackpad pinch ("totalMagnification,steps,x,y"): begin, `steps` changes, end.
    // 29 is NSEventTypeGesture; fields 110, 113 and 132 are the gesture's HID type (8 = zoom), zoom value and phase.
    private func pinch(_ spec: String) {
        let parts = spec.split(separator: ",").compactMap { Double($0) }
        guard parts.count == 4 else { return }
        let steps = Int(parts[1])
        let inView = NSPoint(x: parts[2], y: webView.isFlipped ? parts[3] : Double(webView.bounds.height) - parts[3])
        let inWindow = webView.convert(inView, to: nil)
        for step in 0...(steps + 1) {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3 + Double(step) * 0.016) {
                guard let event = CGEvent(source: nil) else { return }
                event.type = CGEventType(rawValue: 29)!
                event.setIntegerValueField(CGEventField(rawValue: 110)!, value: 8)
                event.setIntegerValueField(CGEventField(rawValue: 132)!, value: step == 0 ? 1 : step == steps + 1 ? 4 : 2)
                event.setDoubleValueField(CGEventField(rawValue: 113)!, value: step == 0 || step == steps + 1 ? 0 : parts[0] / Double(steps))
                event.location = CGPoint(x: inWindow.x, y: NSScreen.screens[0].frame.height - inWindow.y)
                guard let native = NSEvent(cgEvent: event) else { return }
                if step == 1 {
                    FileHandle.standardError.write(Data("pinch event: type \(native.type.rawValue) magnification \(native.type == .magnify ? native.magnification : -1) phase \(native.phase.rawValue)\n".utf8))
                }
                if native.type == .magnify {
                    self.webView.magnify(with: native)
                }
            }
        }
    }

    // Captures what the window server actually composites for this window. `takeSnapshot` repaints the page in
    // software and so hides anything that only goes wrong in GPU-composited layers (blurry text, for one).
    // An app may capture its own windows without the Screen Recording permission.
    private func capture(to path: String) {
        typealias CreateImage = @convention(c) (CGRect, UInt32, UInt32, UInt32) -> Unmanaged<CGImage>?
        guard let symbol = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGWindowListCreateImage") else { return }
        let createImage = unsafeBitCast(symbol, to: CreateImage.self)
        // kCGWindowListOptionIncludingWindow, then kCGWindowImageBoundsIgnoreFraming | kCGWindowImageBestResolution
        guard let image = createImage(.null, 1 << 3, UInt32(window.windowNumber), 1 | (1 << 3))?.takeRetainedValue() else {
            FileHandle.standardError.write(Data("capture failed\n".utf8))
            return
        }
        let titleBar = Int((window.frame.height - window.contentLayoutRect.height) * window.backingScaleFactor)
        let content = image.cropping(to: CGRect(x: 0, y: titleBar, width: image.width, height: image.height - titleBar)) ?? image
        if let png = NSBitmapImageRep(cgImage: content).representation(using: .png, properties: [:]) {
            try? png.write(to: URL(fileURLWithPath: path))
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let payload = message.body as? [String: Any], let body = payload["body"] as? String else { return }
        if payload["type"] as? String == "result" {
            print(body)
            exit(0)
        }
        FileHandle.standardError.write(Data((body + "\n").utf8))
    }
}

let application = NSApplication.shared
let harness = Harness()
application.setActivationPolicy(.regular)
application.delegate = harness
application.run()
