import Foundation

/// A timer that runs on the display. The phone only watches, and asks for changes.
nonisolated struct DisplayTimer: Codable, Equatable, Identifiable, Sendable {
    var id: String
    /// What it's for, if someone said.
    var label: String?
    /// Seconds it runs in all.
    var length: Int
    /// running, paused or done.
    var state: String
    /// Milliseconds since 1970. Nil while paused.
    var endsAt: Double?
    /// Seconds left while paused.
    var left: Int?

    var isDone: Bool { state == "done" }
    var isPaused: Bool { state == "paused" }

    var name: String {
        guard let label, let first = label.first else { return Self.spell(length) }
        return first.uppercased() + String(label.dropFirst())
    }

    /// Whole seconds. The last one counts until it's over, as on the display.
    func secondsLeft(at now: Date) -> Int {
        if let left { return left }
        let end = (endsAt ?? 0) / 1000
        return max(0, Int((end - now.timeIntervalSince1970).rounded(.up)))
    }

    /// From 1 when it starts to 0 when it's done.
    func share(at now: Date) -> Double {
        let remaining = left.map(Double.init) ?? ((endsAt ?? 0) / 1000 - now.timeIntervalSince1970)
        return min(1, max(0, remaining / Double(max(length, 1))))
    }

    /// "9:32" or "1:05:10".
    func countdown(at now: Date) -> String {
        let total = secondsLeft(at: now)
        let hours = total / 3600
        let minutes = total % 3600 / 60
        let seconds = total % 60
        return hours > 0
            ? String(format: "%d:%02d:%02d", hours, minutes, seconds)
            : String(format: "%d:%02d", minutes, seconds)
    }

    /// "1 hour, 5 minutes".
    static func spell(_ total: Int) -> String {
        let parts = [(total / 3600, "hour"), (total % 3600 / 60, "minute"), (total % 60, "second")]
        return parts
            .filter { $0.0 > 0 }
            .map { "\($0.0) \($0.1)\($0.0 == 1 ? "" : "s")" }
            .joined(separator: ", ")
    }
}

nonisolated extension [DisplayTimer] {
    /// The ones still going. Whichever ends first comes first, and paused ones wait at the end.
    var waiting: [DisplayTimer] {
        filter { !$0.isDone }.sorted { ($0.endsAt ?? .infinity) < ($1.endsAt ?? .infinity) }
    }

    var done: [DisplayTimer] { filter(\.isDone) }
}

/// Something to do with a timer: how to ask for it, and what the sample display makes of it.
enum TimerAction {
    case start(seconds: Int, label: String?)
    case add(id: String, seconds: Int)
    case pause(id: String, Bool)
    /// Cancels it, or stops it ringing.
    case stop(id: String)

    var method: String {
        switch self {
        case .start: "POST"
        case .add, .pause: "PATCH"
        case .stop: "DELETE"
        }
    }

    var path: String {
        switch self {
        case .start: "v1/timers"
        case .add(let id, _), .pause(let id, _), .stop(let id): "v1/timers/\(id)"
        }
    }

    var fields: [String: Any]? {
        switch self {
        case .start(let seconds, let label): ["seconds": seconds, "label": (label as Any?) ?? NSNull()]
        case .add(_, let seconds): ["add": seconds]
        case .pause(_, let isPaused): ["paused": isPaused]
        case .stop: nil
        }
    }

    func apply(to timers: inout [DisplayTimer], now: Date = .now) {
        let clock = now.timeIntervalSince1970 * 1000
        func update(_ id: String, _ change: (inout DisplayTimer) -> Void) {
            guard let i = timers.firstIndex(where: { $0.id == id }) else { return }
            change(&timers[i])
        }
        switch self {
        case .start(let seconds, let label):
            timers.append(
                DisplayTimer(
                    id: UUID().uuidString, label: label, length: seconds, state: "running",
                    endsAt: clock + Double(seconds) * 1000, left: nil
                )
            )
        case .add(let id, let seconds):
            update(id) { timer in
                timer.length += seconds
                timer.endsAt = timer.endsAt.map { $0 + Double(seconds) * 1000 }
                timer.left = timer.left.map { $0 + seconds }
            }
        case .pause(let id, let isPaused):
            update(id) { timer in
                let left = timer.secondsLeft(at: now)
                timer.state = isPaused ? "paused" : "running"
                timer.left = isPaused ? left : nil
                timer.endsAt = isPaused ? nil : clock + Double(left) * 1000
            }
        case .stop(let id):
            timers.removeAll { $0.id == id }
        }
    }
}
