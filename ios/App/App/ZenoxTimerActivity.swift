import Foundation
import ActivityKit

@available(iOS 16.2, *)
struct ZenoxTimerActivity: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var endsAt: Date
    }

    var channel: String
    var title: String
}
