import Foundation
import Observation
import UIKit

/// The display as the app sees it, kept up to date while the app is open.
@Observable
final class DisplayStore {
    enum Connection {
        case connecting, live, lost
    }

    private(set) var pairing: Pairing?
    private(set) var isSample = false
    private(set) var connection = Connection.connecting
    private(set) var lastHeard: Date?
    /// What's on the display's screen, once it has been fetched.
    private(set) var picture: CGImage?
    /// Something to tell the person, for a few seconds.
    var notice: String?
    /// A pairing link that came from outside the app, waiting for a yes.
    var invitation: PairingLink?

    /// The last thing the display said.
    private var reported: DeviceState?
    /// Changes on their way, oldest first.
    private var waiting: [Change] = []
    private var isSending = false

    /// The display with the changes on their way already made, so controls respond at once.
    var state: DeviceState? {
        guard var state = reported else { return nil }
        for change in waiting { change.apply(&state) }
        return state
    }

    private var api: DisplayAPI? {
        guard let pairing else { return nil }
        return DisplayAPI(pairing: pairing)
    }

    init(sample: Bool = false) {
        if sample { startSample() } else { pairing = PairingStore.load() }
    }

    // MARK: Pairing

    func pair(with link: PairingLink) async throws {
        let new = try await DisplayAPI.pair(with: link, phoneName: UIDevice.current.name)
        try PairingStore.save(new)
        reset()
        pairing = new
    }

    /// Tells the display too, if it's listening.
    func unpair() async {
        if let api { try? await api.unpair() }
        forget()
    }

    private func forget() {
        PairingStore.clear()
        reset()
        pairing = nil
    }

    private func reset() {
        isSample = false
        reported = nil
        waiting = []
        picture = nil
        lastHeard = nil
        connection = .connecting
    }

    func startSample() {
        reset()
        isSample = true
        reported = .sample
        connection = .live
    }

    func stopSample() {
        reset()
    }

    // MARK: Listening

    /// Listens until cancelled, and keeps trying when the display goes quiet.
    func follow() async {
        guard let api else { return }
        var wait = 1.0
        while !Task.isCancelled {
            do {
                hear(try await api.state())
                wait = 1
                // However this ends, asking for the state again says what happened.
                try? await listen(to: api.events())
            } catch DisplayError.unpaired {
                forget()
                notice = DisplayError.unpaired.errorDescription
                return
            } catch {
                if Task.isCancelled { return }
                connection = .lost
            }
            try? await Task.sleep(for: .seconds(wait))
            wait = min(wait * 2, 10)
        }
    }

    private func listen(to socket: URLSessionWebSocketTask) async throws {
        socket.resume()
        // A lost signal says nothing. Asking now and then finds out.
        let pulse = Task {
            while !Task.isCancelled {
                try await Task.sleep(for: .seconds(15))
                socket.sendPing { error in
                    if error != nil { socket.cancel() }
                }
            }
        }
        defer {
            pulse.cancel()
            socket.cancel(with: .goingAway, reason: nil)
        }
        try await withTaskCancellationHandler {
            while !Task.isCancelled {
                let data: Data
                switch try await socket.receive() {
                case .string(let text): data = Data(text.utf8)
                case .data(let bytes): data = bytes
                @unknown default: continue
                }
                hear(try JSONDecoder().decode(DeviceState.self, from: data))
            }
        } onCancel: {
            socket.cancel(with: .goingAway, reason: nil)
        }
    }

    private func hear(_ state: DeviceState) {
        reported = state
        connection = .live
        lastHeard = .now
    }

    /// Fetches the screen now and then, for as long as someone is looking at the model.
    func watchScreen() async {
        guard let api else { return }
        // Let the display finish what it's drawing.
        try? await Task.sleep(for: .milliseconds(600))
        while !Task.isCancelled {
            if connection == .live, state?.system.screenOn == true, let data = try? await api.screen(), !Task.isCancelled {
                picture = UIImage(data: data)?.cgImage ?? picture
            }
            try? await Task.sleep(for: .seconds(5))
        }
    }

    // MARK: Changing

    func change(_ change: Change) {
        if isSample {
            guard var sample = reported else { return }
            change.apply(&sample)
            reported = sample
            return
        }
        waiting.removeAll { $0.id == change.id }
        waiting.append(change)
        guard !isSending else { return }
        isSending = true
        Task {
            await sendWaiting()
            isSending = false
        }
    }

    /// One at a time, so a fast slider sends only its latest value.
    private func sendWaiting() async {
        while let next = waiting.first, let api {
            do {
                hear(try await api.apply(next))
            } catch {
                notice = error.localizedDescription
            }
            waiting.removeAll { $0.stamp == next.stamp }
        }
    }

    func run(_ command: DisplayCommand, done: String? = nil) async {
        if isSample {
            notice = "This is a sample display, so nothing happened."
            return
        }
        guard let api else { return }
        do {
            let pretended = try await api.run(command)
            notice = pretended ? "The display only pretended. This control isn't connected yet." : done
        } catch {
            notice = error.localizedDescription
        }
    }

    func timer(_ action: TimerAction) async {
        if isSample {
            guard var sample = reported else { return }
            var timers = sample.timers ?? []
            action.apply(to: &timers)
            sample.timers = timers
            reported = sample
            return
        }
        guard let api else { return }
        do {
            hear(try await api.timer(action))
        } catch {
            notice = error.localizedDescription
        }
    }

    // MARK: Looking things up

    func places(matching text: String) async throws -> [Place] {
        guard let api else { return [Place(name: "Boulder, Colorado", latitude: 40.01, longitude: -105.27)] }
        return try await api.places(matching: text)
    }

    func assistants() async throws -> [Assistant] {
        guard let api else { return [Assistant(id: "hermes", name: "Hermes")] }
        return try await api.assistants()
    }
}
