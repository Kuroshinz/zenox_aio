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
        CAPPluginMethod(name: "consumeWorkoutOpen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "workout", returnType: CAPPluginReturnPromise),
    ]

    // Scene callbacks and consumeOpen run on the main queue.
    static var openRequested = false
    static var workoutOpenRequested = false
    static let group = "group.io.zenox.app.calendar"
    static let snapshotKey = "calendar-snapshot"
    static let workoutKey = "workout-snapshot"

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

    @objc func consumeWorkoutOpen(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let open = Self.workoutOpenRequested
            Self.workoutOpenRequested = false
            call.resolve(["open": open])
        }
    }

    @objc func workout(_ call: CAPPluginCall) {
        let raw = call.getString("snapshot") ?? ""
        let snapshot = try? JSONDecoder().decode(ZenoxWorkoutSnapshot.self, from: Data(raw.utf8))
        Task { @MainActor in
            let data = UserDefaults(suiteName: Self.group)
            let value = snapshot == nil ? nil : raw
            if data?.string(forKey: Self.workoutKey) != value {
                data?.set(value, forKey: Self.workoutKey)
                WidgetCenter.shared.reloadTimelines(ofKind: "ZenoxWorkout")
            }
            guard #available(iOS 16.2, *) else { call.resolve(); return }
            let activities = Activity<ZenoxTimerActivity>.activities
            let workouts = activities.filter { $0.attributes.channel == "workout" }
            guard let snapshot, snapshot.expiry > Date(), ActivityAuthorizationInfo().areActivitiesEnabled else {
                for activity in workouts { await activity.end(nil, dismissalPolicy: .immediate) }
                call.resolve()
                return
            }
            let content = ActivityContent(
                state: ZenoxTimerActivity.ContentState(endsAt: snapshot.expiry, workout: snapshot),
                staleDate: snapshot.expiry
            )
            let matching = workouts.first { $0.content.state.workout?.sessionId == snapshot.sessionId }
            do {
                if let matching {
                    if matching.content.state != content.state { await matching.update(content) }
                } else {
                    _ = try Activity.request(
                        attributes: ZenoxTimerActivity(channel: "workout", title: snapshot.title),
                        content: content,
                        pushType: nil
                    )
                }
                for activity in workouts where activity.id != matching?.id {
                    await activity.end(nil, dismissalPolicy: .immediate)
                }
                for activity in activities where activity.attributes.channel == "rest" {
                    await activity.end(nil, dismissalPolicy: .immediate)
                }
                call.resolve()
            } catch {
                call.reject("Unable to start workout Live Activity", nil, error)
            }
        }
    }

    @objc func timer(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { call.resolve(); return }
        guard let channel = call.getString("channel"), channel == "focus" || channel == "rest" || channel == "all" else {
            call.reject("Unknown timer channel")
            return
        }
        Task { @MainActor in
            if channel == "rest" && call.getDouble("endsAt") != nil &&
                Activity<ZenoxTimerActivity>.activities.contains(where: { $0.attributes.channel == "workout" }) {
                call.resolve()
                return
            }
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
