import ActivityKit
import SwiftUI
import WidgetKit

private let calendarURL = URL(string: "io.zenox.app://calendar/today")
private let workoutURL = URL(string: "io.zenox.app://workout/active")

private struct CalendarSnapshot: Decodable {
    struct Item: Decodable {
        var title: String
        var time: String
    }
    var lang: String
    var privatePreview: Bool
    var days: [String: [Item]]
}

private struct CalendarEntry: TimelineEntry {
    var date: Date
    var list: [CalendarSnapshot.Item]
    var privatePreview: Bool
    var vietnamese: Bool
}

private struct CalendarTimeline: TimelineProvider {
    func placeholder(in context: Context) -> CalendarEntry {
        CalendarEntry(date: .now, list: [], privatePreview: true, vietnamese: true)
    }

    func getSnapshot(in context: Context, completion: @escaping (CalendarEntry) -> Void) {
        completion(entry(at: .now, snapshot: load()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<CalendarEntry>) -> Void) {
        let calendar = Calendar.autoupdatingCurrent
        let now = Date()
        let start = calendar.startOfDay(for: now)
        let tomorrow = calendar.date(byAdding: .day, value: 1, to: start) ?? now.addingTimeInterval(86400)
        let end = calendar.date(byAdding: .day, value: 1, to: tomorrow) ?? tomorrow.addingTimeInterval(86400)
        let snapshot = load()
        var boundaries: Set<Date> = [now, tomorrow]
        for day in [start, tomorrow] {
            for item in snapshot?.days[dayKey(day)] ?? [] {
                if let time = itemDate(item.time, on: day), time > now, time < end {
                    boundaries.insert(time.addingTimeInterval(60))
                }
            }
        }
        completion(Timeline(entries: boundaries.sorted().map { entry(at: $0, snapshot: snapshot) }, policy: .after(end)))
    }

    private func load() -> CalendarSnapshot? {
        guard let value = UserDefaults(suiteName: "group.io.zenox.app.calendar")?.string(forKey: "calendar-snapshot") else { return nil }
        return try? JSONDecoder().decode(CalendarSnapshot.self, from: Data(value.utf8))
    }

    private func dayKey(_ date: Date) -> String {
        let value = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", value.year ?? 0, value.month ?? 0, value.day ?? 0)
    }

    private func itemDate(_ time: String, on day: Date) -> Date? {
        let parts = time.split(separator: ":").compactMap { Int($0) }
        guard parts.count == 2 else { return nil }
        return Calendar.autoupdatingCurrent.date(bySettingHour: parts[0], minute: parts[1], second: 0, of: day)
    }

    private func entry(at date: Date, snapshot: CalendarSnapshot?) -> CalendarEntry {
        let items = snapshot?.days[dayKey(date)] ?? []
        let visible = items.filter { (itemDate($0.time, on: date)?.addingTimeInterval(60) ?? .distantFuture) > date }
        return CalendarEntry(date: date, list: visible, privatePreview: snapshot?.privatePreview ?? true, vietnamese: snapshot?.lang != "en")
    }
}

private struct CalendarWidgetView: View {
    @Environment(\.widgetFamily) private var family
    var entry: CalendarEntry

    var body: some View {
        widgetContent.widgetURL(calendarURL)
    }

    @ViewBuilder private var widgetContent: some View {
        if #available(iOS 17.0, *) {
            content.containerBackground(.fill.tertiary, for: .widget)
        } else {
            content.padding(8)
        }
    }

    private var compact: Bool {
        if #available(iOS 16.0, *) { return family == .accessoryRectangular }
        return false
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 3) {
            Label(entry.vietnamese ? "Lịch Zenox" : "Zenox Calendar", systemImage: "calendar")
                .font(.caption.bold()).lineLimit(1)
            if compact {
                if let first = entry.list.first(where: { !$0.time.isEmpty }) {
                    Text(entry.privatePreview ? first.time : "\(first.time) · \(first.title)")
                        .font(.headline).lineLimit(1).privacySensitive(!entry.privatePreview)
                }
                Text(entry.vietnamese ? "\(entry.list.count) mục còn lại" : "\(entry.list.count) remaining")
                    .font(.caption2)
            } else if entry.list.isEmpty {
                Text(entry.vietnamese ? "Không có lịch sắp tới" : "No upcoming items").font(.caption)
            } else {
                ForEach(Array(entry.list.prefix(family == .systemSmall ? 2 : 3).enumerated()), id: \.offset) { row in
                    Text(row.element.time.isEmpty ? row.element.title : "\(row.element.time) · \(row.element.title)")
                        .font(.caption).lineLimit(1).privacySensitive()
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct ZenoxCalendarWidget: Widget {
    private var families: [WidgetFamily] {
        if #available(iOS 16.0, *) { return [.systemSmall, .systemMedium, .accessoryRectangular] }
        return [.systemSmall, .systemMedium]
    }
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ZenoxCalendar", provider: CalendarTimeline()) { entry in
            CalendarWidgetView(entry: entry)
        }
        .configurationDisplayName("Zenox Calendar")
        .description("See your upcoming schedule.")
        .supportedFamilies(families)
    }
}

private struct WorkoutEntry: TimelineEntry {
    let date: Date
    let workout: ZenoxWorkoutSnapshot?
}

private struct WorkoutTimeline: TimelineProvider {
    func placeholder(in context: Context) -> WorkoutEntry { WorkoutEntry(date: .now, workout: nil) }

    func getSnapshot(in context: Context, completion: @escaping (WorkoutEntry) -> Void) {
        completion(entry())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<WorkoutEntry>) -> Void) {
        let current = entry()
        var entries = [current]
        if let workout = current.workout {
            if let restEnd = workout.restDeadline, restEnd > current.date, restEnd < workout.expiry {
                entries.append(WorkoutEntry(date: restEnd, workout: workout))
            }
            entries.append(WorkoutEntry(date: workout.expiry, workout: nil))
        }
        completion(Timeline(entries: entries, policy: .never))
    }

    private func entry() -> WorkoutEntry {
        let now = Date()
        guard let raw = UserDefaults(suiteName: "group.io.zenox.app.calendar")?.string(forKey: "workout-snapshot"),
              let snapshot = try? JSONDecoder().decode(ZenoxWorkoutSnapshot.self, from: Data(raw.utf8)),
              snapshot.expiry > now else { return WorkoutEntry(date: now, workout: nil) }
        return WorkoutEntry(date: now, workout: snapshot)
    }
}

private struct WorkoutWidgetView: View {
    let entry: WorkoutEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        if #available(iOS 17.0, *) {
            content.containerBackground(.fill.tertiary, for: .widget)
        } else {
            content.padding(8)
        }
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let workout = entry.workout {
                workoutStatus(workout)
                Text(workout.next?.exercise ?? workout.title).font(.headline).lineLimit(1).privacySensitive()
                if let next = workout.next {
                    let detail = [next.position, next.target].compactMap { $0 }.joined(separator: " · ")
                    Text(detail)
                        .font(.caption2).foregroundStyle(.secondary).lineLimit(1).monospacedDigit().privacySensitive()
                } else if family == .systemSmall {
                    Text("\(workout.completed)/\(workout.total)")
                        .font(.caption2).foregroundStyle(.secondary).lineLimit(1).monospacedDigit()
                }
            } else {
                Label("Zenox Workout", systemImage: "dumbbell").font(.caption.bold()).lineLimit(1)
                Text("Open training").font(.caption)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .widgetURL(workoutURL)
    }

    @ViewBuilder private func workoutStatus(_ workout: ZenoxWorkoutSnapshot) -> some View {
        let vietnamese = workout.lang == "vi"
        if #available(iOS 16.0, *),
           let end = workout.restDeadline, end > entry.date {
            HStack(spacing: 4) {
                Label(vietnamese ? "Nghỉ" : "Rest", systemImage: "timer")
                    .fixedSize()
                Text(timerInterval: entry.date...end, countsDown: true, showsHours: false)
                    .monospacedDigit()
            }
            .font(.caption.bold()).lineLimit(1).widgetAccentable()
        } else if workout.next != nil {
            Label(vietnamese ? "Hiệp tiếp theo" : "Next set", systemImage: "dumbbell")
                .font(.caption.bold()).lineLimit(1)
        } else {
            Label("Zenox Workout", systemImage: "dumbbell").font(.caption.bold()).lineLimit(1)
        }
    }
}

private struct ZenoxWorkoutWidget: Widget {
    private var families: [WidgetFamily] {
        if #available(iOS 16.0, *) { return [.systemSmall, .accessoryRectangular] }
        return [.systemSmall]
    }

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ZenoxWorkout", provider: WorkoutTimeline()) { entry in
            WorkoutWidgetView(entry: entry)
        }
        .configurationDisplayName("Zenox Workout")
        .description("See your rest timer and the next set.")
        .supportedFamilies(families)
    }
}

@available(iOS 16.2, *)
private struct ZenoxLiveTimerWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: ZenoxTimerActivity.self) { context in
            if let workout = context.state.workout {
                workoutActivity(workout)
            } else {
                HStack {
                    Label(context.attributes.title, systemImage: "timer").lineLimit(2)
                    Spacer()
                    timer(context)
                }
                .padding()
                .widgetURL(calendarURL)
            }
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Image(systemName: context.state.workout == nil ? "timer" : "dumbbell") }
                DynamicIslandExpandedRegion(.trailing) { activityStatus(context) }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(context.state.workout?.next?.exercise ?? context.attributes.title).lineLimit(1).privacySensitive()
                        if let next = context.state.workout?.next {
                            Text([next.position, next.target].compactMap { $0 }.joined(separator: " · "))
                                .font(.caption2).foregroundStyle(.secondary).lineLimit(1).monospacedDigit().privacySensitive()
                        }
                    }
                }
            } compactLeading: {
                Image(systemName: context.state.workout == nil ? "timer" : "dumbbell")
            } compactTrailing: {
                activityStatus(context).frame(maxWidth: 55)
            } minimal: {
                Image(systemName: context.state.workout == nil ? "timer" : "dumbbell")
            }.widgetURL(context.state.workout == nil ? calendarURL : workoutURL)
        }
    }

    private func workoutActivity(_ snapshot: ZenoxWorkoutSnapshot) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack {
                Label(snapshot.title, systemImage: "dumbbell").font(.caption.bold()).lineLimit(1).privacySensitive()
                Spacer()
                workoutStatus(snapshot)
            }
            if let next = snapshot.next {
                Text(next.exercise).font(.headline).lineLimit(1).privacySensitive()
                Text([next.position, next.target].compactMap { $0 }.joined(separator: " · "))
                    .font(.caption).foregroundStyle(.secondary).privacySensitive()
            }
            if let workoutURL {
                Link(snapshot.lang == "vi" ? "Mở để ghi hiệp" : "Open to log a set", destination: workoutURL)
                    .font(.subheadline.bold())
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 6)
                    .background(.thinMaterial, in: Capsule())
            }
        }
        .padding()
        .widgetURL(workoutURL)
    }

    @ViewBuilder private func workoutStatus(_ snapshot: ZenoxWorkoutSnapshot) -> some View {
        let now = Date()
        if let end = snapshot.restDeadline, end > now {
            Text(timerInterval: now...end, countsDown: true, showsHours: false).monospacedDigit()
        } else {
            Text("\(snapshot.completed)/\(snapshot.total)").monospacedDigit()
        }
    }

    @ViewBuilder private func activityStatus(_ context: ActivityViewContext<ZenoxTimerActivity>) -> some View {
        if let workout = context.state.workout { workoutStatus(workout) }
        else { timer(context) }
    }

    @ViewBuilder private func timer(_ context: ActivityViewContext<ZenoxTimerActivity>) -> some View {
        let now = Date()
        if context.isStale || context.state.endsAt <= now {
            Text("0:00").monospacedDigit()
        } else {
            Text(timerInterval: now...context.state.endsAt, countsDown: true).monospacedDigit()
        }
    }
}

@main
struct ZenoxWidgets: WidgetBundle {
    @WidgetBundleBuilder var body: some Widget {
        ZenoxCalendarWidget()
        ZenoxWorkoutWidget()
        if #available(iOS 16.2, *) {
            ZenoxLiveTimerWidget()
        }
    }
}
