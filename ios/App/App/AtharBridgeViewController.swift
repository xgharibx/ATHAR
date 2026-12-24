import Capacitor
import UIKit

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
///   setEnabled({ enabled })
@objc(BackSwipePlugin)
public class BackSwipePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BackSwipePlugin"
    public let jsName = "BackSwipe"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setEnabled", returnType: CAPPluginReturnPromise),
    ]

    @objc func setEnabled(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        DispatchQueue.main.async {
            self.bridge?.webView?.allowsBackForwardNavigationGestures = enabled
            call.resolve()
        }
    }
}
