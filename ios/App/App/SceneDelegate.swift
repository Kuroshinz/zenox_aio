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
        guard url.scheme == "io.zenox.app" else { return false }
        let event: String
        if url.host == "calendar" && url.path == "/today" {
            ZenoxCalendarWidgetPlugin.openRequested = true
            event = "zenox-open-calendar"
        } else if url.host == "workout" && url.path == "/active" {
            ZenoxCalendarWidgetPlugin.workoutOpenRequested = true
            event = "zenox-open-workout"
        } else {
            return false
        }
        if let controller = window?.rootViewController as? ZenoxBridgeViewController {
            controller.webView?.evaluateJavaScript("window.dispatchEvent(new Event('\(event)'))")
        }
        return true
    }
}
