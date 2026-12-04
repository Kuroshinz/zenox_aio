import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = ZenoxBridgeViewController()
        window?.makeKeyAndVisible()

        for context in connectionOptions.urlContexts { handleCalendarURL(context.url) }
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        let forwarded = Set(URLContexts.filter { !handleCalendarURL($0.url) })
        if !forwarded.isEmpty { SceneDelegateProxy.shared.scene(scene, openURLContexts: forwarded) }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        AppDelegate.requestCalendarMaintenance()
    }

    @discardableResult
    private func handleCalendarURL(_ url: URL) -> Bool {
        guard url.scheme == "io.zenox.app", url.host == "calendar", url.path == "/today" else { return false }
        ZenoxCalendarWidgetPlugin.openRequested = true
        if let controller = window?.rootViewController as? ZenoxBridgeViewController {
            controller.webView?.evaluateJavaScript("window.dispatchEvent(new Event('zenox-open-calendar'))")
        }
        return true
    }
}
