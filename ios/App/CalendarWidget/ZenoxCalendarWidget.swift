import ActivityKit
import SwiftUI
import WidgetKit

private let calendarURL = URL(string: "io.zenox.app://calendar/today")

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

@available(iOS 16.2, *)
private struct ZenoxLiveTimerWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: ZenoxTimerActivity.self) { context in
            HStack {
                Label(context.attributes.title, systemImage: "timer").lineLimit(2)
                Spacer()
                timer(context)
            }
            .padding()
            .widgetURL(calendarURL)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Image(systemName: "timer") }
                DynamicIslandExpandedRegion(.trailing) { timer(context) }
                DynamicIslandExpandedRegion(.bottom) { Text(context.attributes.title).lineLimit(1) }
            } compactLeading: {
                Image(systemName: "timer")
            } compactTrailing: {
                timer(context).frame(maxWidth: 55)
            } minimal: {
                Image(systemName: "timer")
            }.widgetURL(calendarURL)
        }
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
        if #available(iOS 16.2, *) {
            ZenoxLiveTimerWidget()
        }
    }
}
