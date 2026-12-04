import UIKit
import Capacitor
import BackgroundTasks
import ActivityKit
import WidgetKit

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?
    private static let calendarRefreshID = "io.zenox.app.calendar.refresh"

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: Self.calendarRefreshID, using: nil) { task in
            guard let refresh = task as? BGAppRefreshTask else {
                task.setTaskCompleted(success: false)
                return
            }
            Self.refreshCalendar(refresh)
        }
        return true
    }

    static func requestCalendarMaintenance() {
        let widgetIsConfigured = UserDefaults(suiteName: ZenoxCalendarWidgetPlugin.group)?
            .string(forKey: ZenoxCalendarWidgetPlugin.snapshotKey) != nil
        let ends: [Date]
        if #available(iOS 16.2, *) {
            ends = Activity<ZenoxTimerActivity>.activities.map { $0.content.state.endsAt }
        } else {
            ends = []
        }
        guard widgetIsConfigured || !ends.isEmpty else { return }
        let request = BGAppRefreshTaskRequest(identifier: calendarRefreshID)
        request.earliestBeginDate = ends.min() ?? Calendar.autoupdatingCurrent.nextDate(
            after: Date(), matching: DateComponents(hour: 0, minute: 0), matchingPolicy: .nextTime
        )
        // The system can defer or skip this optional maintenance. Timed alerts
        // are already scheduled separately with UserNotifications.
        try? BGTaskScheduler.shared.submit(request)
    }

    private static func refreshCalendar(_ task: BGAppRefreshTask) {
        let work = Task {
            let now = Date()
            if #available(iOS 16.2, *) {
                for activity in Activity<ZenoxTimerActivity>.activities where !Task.isCancelled {
                    if activity.content.state.endsAt <= now {
                        await activity.end(nil, dismissalPolicy: .immediate)
                    }
                }
            }
            if !Task.isCancelled { WidgetCenter.shared.reloadTimelines(ofKind: "ZenoxCalendar") }
            task.setTaskCompleted(success: !Task.isCancelled)
        }
        task.expirationHandler = { work.cancel() }
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}
