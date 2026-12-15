import Cocoa
import WebKit

final class GameWebView: WKWebView {
    override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) {
        // Keep gameplay focused: strip web Reload / Inspect items
        menu.items.removeAll { item in
            let title = item.title.lowercased()
            return title.contains("reload") || title.contains("inspect")
        }
        super.willOpenMenu(menu, with: event)
    }

    override var acceptsFirstResponder: Bool { true }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    private var window: NSWindow!
    private var webView: GameWebView!

    private let storageKeys = [
        "defender_arcade_highscores_v1",
        "defender_arcade_settings_v1",
        "defender_arcade_keybindings_v1",
    ]

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        setupMenuBar()
        setupWindowAndWebView()
        loadGame()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }

    func windowDidBecomeKey(_ notification: Notification) {
        window?.makeFirstResponder(webView)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        window?.makeFirstResponder(webView)
    }

    // MARK: - Window & WKWebView Setup

    private func setupWindowAndWebView() {
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        config.preferences.isElementFullscreenEnabled = true

        let userContent = config.userContentController
        userContent.add(self, name: "defenderStorage")
        userContent.add(self, name: "defenderNative")

        // Hydrate UserDefaults into window.__DEFENDER_NATIVE_STORAGE__ before scripts execute
        var initialStore: [String: String] = [:]
        let defaults = UserDefaults.standard
        for key in storageKeys {
            if let val = defaults.string(forKey: key) {
                initialStore[key] = val
            }
        }
        let jsonStr: String
        if let data = try? JSONSerialization.data(withJSONObject: initialStore, options: []),
           let str = String(data: data, encoding: .utf8) {
            jsonStr = str
        } else {
            jsonStr = "{}"
        }
        let preloadScript = WKUserScript(
            source: "window.__DEFENDER_NATIVE_STORAGE__ = \(jsonStr);",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        userContent.addUserScript(preloadScript)

        let rect = NSRect(x: 0, y: 0, width: 1120, height: 740)
        window = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "DEFENDER"
        window.backgroundColor = .black
        window.minSize = NSSize(width: 800, height: 540)
        window.collectionBehavior = [.fullScreenPrimary]
        window.center()
        window.delegate = self

        webView = GameWebView(frame: rect, configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.allowsBackForwardNavigationGestures = false
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground")

        window.contentView = webView
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(webView)
    }

    private func loadGame() {
        guard let htmlURL = Bundle.main.url(forResource: "game", withExtension: "html") else {
            let alert = NSAlert()
            alert.messageText = "Missing Game Resources"
            alert.informativeText = "Could not locate game.html inside the application bundle."
            alert.alertStyle = .critical
            alert.runModal()
            NSApp.terminate(nil)
            return
        }
        webView.loadFileURL(htmlURL, allowingReadAccessTo: htmlURL.deletingLastPathComponent())
    }

    // MARK: - WKScriptMessageHandler

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }

        if message.name == "defenderStorage" {
            if let key = body["key"] as? String, let value = body["value"] as? String {
                UserDefaults.standard.set(value, forKey: key)
            }
        } else if message.name == "defenderNative" {
            if let action = body["action"] as? String, action == "toggleFullscreen" {
                window.toggleFullScreen(nil)
            }
        }
    }

    // MARK: - Native Menu Bar Actions

    @objc private func menuNewGame(_ sender: Any?) {
        webView.evaluateJavaScript("window.Defender && window.Defender._instance && window.Defender._instance.startNewGame();", completionHandler: nil)
    }

    @objc private func menuTogglePause(_ sender: Any?) {
        webView.evaluateJavaScript("window.Defender && window.Defender._instance && window.Defender._instance.togglePause();", completionHandler: nil)
    }

    @objc private func menuToggleMute(_ sender: Any?) {
        webView.evaluateJavaScript("window.Defender && window.Defender._instance && window.Defender._instance.toggleMute();", completionHandler: nil)
    }

    @objc private func menuAbout(_ sender: Any?) {
        let alert = NSAlert()
        alert.messageText = "DEFENDER — Classic Arcade Space Shooter"
        alert.informativeText = "Retro 1980s arcade space shooter inspired by the 1981 classic.\n\nPatrol the planet, rescue humanoids, and survive the alien waves."
        alert.alertStyle = .informational
        alert.runModal()
    }

    private func setupMenuBar() {
        let mainMenu = NSMenu()

        // App Menu
        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let appMenu = NSMenu()
        appItem.submenu = appMenu
        appMenu.addItem(withTitle: "About DEFENDER", action: #selector(menuAbout(_:)), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Hide DEFENDER", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let hideOthers = appMenu.addItem(withTitle: "Hide Others", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(withTitle: "Show All", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Quit DEFENDER", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")

        // Game Menu
        let gameItem = NSMenuItem()
        mainMenu.addItem(gameItem)
        let gameMenu = NSMenu(title: "Game")
        gameItem.submenu = gameMenu
        gameMenu.addItem(withTitle: "New Game", action: #selector(menuNewGame(_:)), keyEquivalent: "n")
        gameMenu.addItem(withTitle: "Pause / Resume", action: #selector(menuTogglePause(_:)), keyEquivalent: "p")
        let muteItem = gameMenu.addItem(withTitle: "Toggle Mute", action: #selector(menuToggleMute(_:)), keyEquivalent: "m")
        muteItem.keyEquivalentModifierMask = [.command, .shift]

        // Edit Menu (supports initials text input)
        let editItem = NSMenuItem()
        mainMenu.addItem(editItem)
        let editMenu = NSMenu(title: "Edit")
        editItem.submenu = editMenu
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")

        // View Menu
        let viewItem = NSMenuItem()
        mainMenu.addItem(viewItem)
        let viewMenu = NSMenu(title: "View")
        viewItem.submenu = viewMenu
        let fsItem = viewMenu.addItem(withTitle: "Toggle Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fsItem.keyEquivalentModifierMask = [.command, .control]

        // Window Menu
        let windowItem = NSMenuItem()
        mainMenu.addItem(windowItem)
        let windowMenu = NSMenu(title: "Window")
        windowItem.submenu = windowMenu
        windowMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.miniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "Zoom", action: #selector(NSWindow.zoom(_:)), keyEquivalent: "")
        windowMenu.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")

        NSApp.mainMenu = mainMenu
        NSApp.windowsMenu = windowMenu
    }
}

@main
struct DefenderLauncher {
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.regular)
        let delegate = AppDelegate()
        app.delegate = delegate
        app.activate(ignoringOtherApps: true)
        app.run()
    }
}
