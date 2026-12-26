import Capacitor
import UIKit
import WebKit

/// Registers the small native bridges that are implemented in this app rather
/// than shipped as separate Capacitor packages.
final class AtharBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        guard let bridge else { return }

        // The saved-data copy goes in before the page's own code runs, so a
        // web storage the system cleared is filled back before the app reads it.
        if let restore = NativeVault.restoreScript() {
            webView?.configuration.userContentController.addUserScript(restore)
        }
        // How the app was opened, for the page to read as it starts (src/main.tsx).
        if AppDelegate.reopened {
            let told = "window.AtharLaunch={take:function(){return ''},reopened:function(){return true}};"
            webView?.configuration.userContentController.addUserScript(WKUserScript(source: told, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        webView?.configuration.userContentController.add(BackPictures(), name: "backPictures")

        bridge.registerPluginInstance(AuthBridgePlugin())
        bridge.registerPluginInstance(AppleSignInPlugin())
        bridge.registerPluginInstance(ShareBridgePlugin())
        bridge.registerPluginInstance(WidgetRefreshPlugin())
        bridge.registerPluginInstance(PrayerActivityPlugin())
        bridge.registerPluginInstance(CompassPlugin())
        bridge.registerPluginInstance(QuranAudioPlugin())
        bridge.registerPluginInstance(StoreReviewPlugin())
        bridge.registerPluginInstance(AppLockPlugin())
        bridge.registerPluginInstance(AppIconPlugin())
        bridge.registerPluginInstance(PrayerTopUpPlugin())
        bridge.registerPluginInstance(VoiceTasbeehPlugin())
        bridge.registerPluginInstance(SpotlightPlugin())
        bridge.registerPluginInstance(AdhanAlarmPlugin())
        bridge.registerPluginInstance(LocationAccessPlugin())
        bridge.registerPluginInstance(ScreenAwakePlugin())
        bridge.registerPluginInstance(InAppBrowserPlugin())
        bridge.registerPluginInstance(NotificationActionsPlugin())
        bridge.registerPluginInstance(AskDoorsPlugin())
        bridge.registerPluginInstance(AskVoicePlugin())
        bridge.registerPluginInstance(SystemSettingsPlugin())
        bridge.registerPluginInstance(NativeUIPlugin())
        bridge.registerPluginInstance(AtharHapticsPlugin())
        bridge.registerPluginInstance(BackSwipePlugin())
        AppDelegate.flushPendingNativeAuthURL()
    }
}

/// iOS's swipe from the screen's edge to go back, over the app's own history
/// (WKWebView's gesture, with the page following the finger). The app turns it
/// off where a sideways swipe means something else (the mushaf's pages, a
/// dhikr card's swipe) and on the home (src/lib/backSwipe.ts).
///
/// WebKit keeps a picture of each page that is left, to show beneath the next
/// one while that is swiped away, but only as long as its swipe is allowed.
/// Turned off on the home, the way back to the home uncovered a white sheet. So
/// it stays allowed, and is turned off at its edges.
///
/// While something is open over the page (`follow`), the same swipe is the
/// app's own, and closes that (OpenSwipe).
///
///   setEnabled({ enabled, follow })
@objc(BackSwipePlugin)
public class BackSwipePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BackSwipePlugin"
    public let jsName = "BackSwipe"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setEnabled", returnType: CAPPluginReturnPromise),
    ]

    /// What the app asked for last.
    private static var enabled = false
    private static var follow = false
    /// No pictures now: what the app asks for meanwhile waits.
    private static var held = false

    @objc func setEnabled(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        let follow = call.getBool("follow") ?? false
        DispatchQueue.main.async {
            Self.enabled = enabled
            Self.follow = follow
            if let webView = self.bridge?.webView { Self.apply(to: webView) }
            call.resolve()
        }
    }

    private static func apply(to webView: WKWebView) {
        OpenSwipe.shared.set(follow, in: webView)
        if held { return }
        webView.allowsBackForwardNavigationGestures = true
        let edges = (webView.gestureRecognizers ?? []).compactMap { $0 as? UIScreenEdgePanGestureRecognizer }.filter { $0 !== OpenSwipe.shared.edge }
        for edge in edges {
            edge.isEnabled = enabled
            edge.addTarget(BlankSheet.shared, action: #selector(BlankSheet.swiped(_:)))
        }
        // Should an iOS have its edges elsewhere, the whole of it is turned off, as before.
        if edges.isEmpty { webView.allowsBackForwardNavigationGestures = enabled }
    }

    /// Runs `work` while no pictures are taken, until it calls back.
    static func withoutPictures(in webView: WKWebView, _ work: (@escaping () -> Void) -> Void) {
        takePictures(false, in: webView)
        work { takePictures(true, in: webView) }
    }

    fileprivate static func takePictures(_ on: Bool, in webView: WKWebView) {
        held = !on
        if on { apply(to: webView) } else { webView.allowsBackForwardNavigationGestures = false }
    }
}

/// The swipe from the edge while a sheet, a cover or a menu is open: that follows
/// the finger and closes, and the page beneath stays where it is. The page moves
/// it, as with Android's back gesture (src/lib/backStack.ts).
private final class OpenSwipe: NSObject {
    static let shared = OpenSwipe()
    let edge = UIScreenEdgePanGestureRecognizer()

    func set(_ on: Bool, in webView: WKWebView) {
        if edge.view !== webView {
            edge.addTarget(self, action: #selector(swiped(_:)))
            webView.addGestureRecognizer(edge)
            webView.scrollView.panGestureRecognizer.require(toFail: edge)
        }
        edge.edges = webView.effectiveUserInterfaceLayoutDirection == .rightToLeft ? .right : .left
        // (Turned off under the finger that has just closed the last sheet, it is over: nothing is left to call off.)
        edge.isEnabled = on
    }

    @objc private func swiped(_ edge: UIScreenEdgePanGestureRecognizer) {
        guard let webView = edge.view as? WKWebView, webView.bounds.width > 0 else { return }
        let inward: CGFloat = edge.edges == .right ? -1 : 1
        let way = max(0, edge.translation(in: webView).x * inward) / webView.bounds.width
        switch edge.state {
        case .began, .changed:
            // Two thirds of the way across is all of it.
            tell(webView, "window.__atharBackPreview&&window.__atharBackPreview(\(min(1, way * 1.5)),'\(edge.edges == .right ? "right" : "left")')")
        case .ended where way > 0.3 || edge.velocity(in: webView).x * inward > 500:
            tell(webView, "window.__atharBackClose&&window.__atharBackClose()")
        case .ended, .cancelled, .failed:
            tell(webView, "window.__atharBackPreview&&window.__atharBackPreview('cancel')")
        default:
            break
        }
    }

    private func tell(_ webView: WKWebView, _ script: String) {
        webView.evaluateJavaScript(script, completionHandler: nil)
    }
}

/// The page says when it lays screens in its history that have not been on the glass (src/lib/backPictures.ts): iOS would
/// take the page that is there for their picture. By a message, and not by a plugin: it arrives in step with the history.
private final class BackPictures: NSObject, WKScriptMessageHandler {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let webView = message.webView, let on = message.body as? Bool else { return }
        BackSwipePlugin.takePictures(on, in: webView)
    }
}

/// A page that WebKit has no picture of, for it has not been on the screen, is a
/// white sheet under the swipe. It takes the colour the app gives the phone's bars.
private final class BlankSheet: NSObject {
    static let shared = BlankSheet()

    @objc func swiped(_ edge: UIScreenEdgePanGestureRecognizer) {
        guard edge.state == .began || edge.state == .changed,
              let webView = edge.view as? WKWebView, let colour = webView.themeColor else { return }
        var views = webView.subviews
        while let view = views.popLast() {
            if view === webView.scrollView { continue }
            views += view.subviews
            var white: CGFloat = 0
            var alpha: CGFloat = 0
            guard view.layer.contents == nil, view.bounds.size == webView.bounds.size,
                  view.backgroundColor?.getWhite(&white, alpha: &alpha) == true, white > 0.98, alpha > 0.98 else { continue }
            view.backgroundColor = colour
        }
    }
}
