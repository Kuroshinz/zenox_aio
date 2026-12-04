import ActivityKit
import Capacitor
import WidgetKit

@objc(ZenoxCalendarWidgetPlugin)
public class ZenoxCalendarWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ZenoxCalendarWidgetPlugin"
    public let jsName = "ZenoxCalendarWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "publish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "timer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "consumeOpen", returnType: CAPPluginReturnPromise),
    ]

    // Scene callbacks and consumeOpen run on the main queue.
    static var openRequested = false
    static let group = "group.io.zenox.app.calendar"
    static let snapshotKey = "calendar-snapshot"

    @objc func publish(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.group) != nil,
                  let data = UserDefaults(suiteName: Self.group) else {
                call.reject("Calendar App Group is unavailable")
                return
            }
            let snapshot = call.getString("snapshot") ?? ""
            if (data.string(forKey: Self.snapshotKey) ?? "") != snapshot {
                if snapshot.isEmpty { data.removeObject(forKey: Self.snapshotKey) }
                else { data.set(snapshot, forKey: Self.snapshotKey) }
                WidgetCenter.shared.reloadTimelines(ofKind: "ZenoxCalendar")
            }
            call.resolve()
        }
    }

    @objc func consumeOpen(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let open = Self.openRequested
            Self.openRequested = false
            call.resolve(["open": open])
        }
    }

    @objc func timer(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { call.resolve(); return }
        guard let channel = call.getString("channel"), channel == "focus" || channel == "rest" || channel == "all" else {
            call.reject("Unknown timer channel")
            return
        }
        Task { @MainActor in
            let current = Activity<ZenoxTimerActivity>.activities.filter {
                channel == "all" || $0.attributes.channel == channel
            }
            guard let value = call.getDouble("endsAt"), value.isFinite,
                  channel != "all", ActivityAuthorizationInfo().areActivitiesEnabled else {
                for activity in current { await activity.end(nil, dismissalPolicy: .immediate) }
                call.resolve()
                return
            }
            let endsAt = Date(timeIntervalSince1970: value / 1000)
            guard endsAt > Date() else {
                for activity in current { await activity.end(nil, dismissalPolicy: .immediate) }
                call.resolve()
                return
            }
            let content = ActivityContent(state: ZenoxTimerActivity.ContentState(endsAt: endsAt), staleDate: endsAt)
            do {
                if let activity = current.first {
                    await activity.update(content)
                    for duplicate in current.dropFirst() { await duplicate.end(nil, dismissalPolicy: .immediate) }
                } else {
                    _ = try Activity.request(
                        attributes: ZenoxTimerActivity(channel: channel, title: call.getString("title") ?? "Zenox"),
                        content: content,
                        pushType: nil
                    )
                }
                call.resolve()
            } catch {
                call.reject("Unable to start Live Activity", nil, error)
            }
        }
    }
}
