import Foundation
import ActivityKit

struct ZenoxWorkoutSnapshot: Codable, Hashable {
    struct NextSet: Codable, Hashable {
        var exercise: String
        var position: String
        var target: String?
    }
    var sessionId: String
    var startedAt: Double
    var title: String
    var completed: Int
    var total: Int
    var restEnd: Double?
    var next: NextSet?
    var lang: String

    var expiry: Date { Date(timeIntervalSince1970: startedAt / 1000 + 8 * 3600) }
    var restDeadline: Date? { restEnd.map { Date(timeIntervalSince1970: $0 / 1000) } }
}

@available(iOS 16.2, *)
struct ZenoxTimerActivity: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var endsAt: Date
        var workout: ZenoxWorkoutSnapshot? = nil
    }

    var channel: String
    var title: String
}
