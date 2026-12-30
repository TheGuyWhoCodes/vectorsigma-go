import Foundation

enum DisplayError: LocalizedError {
    /// The display doesn't know this phone any more.
    case unpaired
    case unreachable
    case message(String)

    var errorDescription: String? {
        switch self {
        case .unpaired: "This phone was removed from the display. Pair it again to carry on."
        case .unreachable: "Can't reach the display. Check that it's on, and that Tailscale is on here."
        case .message(let text): text
        }
    }
}

/// Talks to the dashboard's API.
struct DisplayAPI {
    let pairing: Pairing

    private static let session: URLSession = {
        let settings = URLSessionConfiguration.ephemeral
        settings.timeoutIntervalForRequest = 12
        settings.waitsForConnectivity = false
        return URLSession(configuration: settings)
    }()

    static func pair(with link: PairingLink, phoneName: String) async throws -> Pairing {
        struct Answer: Decodable {
            let id: String
            let key: String
        }
        var request = URLRequest(url: link.address.appending(path: "v1/pair"))
        request.httpMethod = "POST"
        try request.setJSON(["code": link.code, "name": phoneName])
        let answer = try decode(Answer.self, from: try await send(request))
        return Pairing(id: answer.id, key: answer.key, address: link.address)
    }

    func state() async throws -> DeviceState {
        try Self.decode(DeviceState.self, from: try await Self.send(request("v1/state")))
    }

    func apply(_ change: Change) async throws -> DeviceState {
        var request = self.request("v1/\(change.section.rawValue)", method: "PATCH")
        try request.setJSON(change.fields)
        return try Self.decode(DeviceState.self, from: try await Self.send(request))
    }

    func timer(_ action: TimerAction) async throws -> DeviceState {
        var request = self.request(action.path, method: action.method)
        if let fields = action.fields { try request.setJSON(fields) }
        return try Self.decode(DeviceState.self, from: try await Self.send(request))
    }

    func places(matching text: String) async throws -> [Place] {
        var request = self.request("v1/places")
        request.url?.append(queryItems: [URLQueryItem(name: "q", value: text)])
        return try Self.decode([Place].self, from: try await Self.send(request))
    }

    func assistants() async throws -> [Assistant] {
        try Self.decode([Assistant].self, from: try await Self.send(request("v1/pipelines")))
    }

    /// A JPEG of what's on the screen.
    func screen() async throws -> Data {
        try await Self.send(request("v1/screen"))
    }

    /// Answers whether the display only pretended to do it.
    func run(_ command: DisplayCommand) async throws -> Bool {
        struct Answer: Decodable {
            let simulated: Bool
        }
        let data = try await Self.send(request(command.rawValue, method: "POST"))
        return (try? JSONDecoder().decode(Answer.self, from: data))?.simulated ?? false
    }

    func unpair() async throws {
        _ = try await Self.send(request("v1/pair", method: "DELETE"))
    }

    /// Sends the whole state on connecting, then again after every change.
    func events() -> URLSessionWebSocketTask {
        var request = self.request("v1/events")
        if let url = request.url, var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) {
            parts.scheme = parts.scheme == "https" ? "wss" : "ws"
            request.url = parts.url
        }
        return Self.session.webSocketTask(with: request)
    }

    private func request(_ path: String, method: String = "GET") -> URLRequest {
        var request = URLRequest(url: pairing.address.appending(path: path))
        request.httpMethod = method
        request.setValue("Bearer \(pairing.key)", forHTTPHeaderField: "Authorization")
        return request
    }

    private static func send(_ request: URLRequest) async throws -> Data {
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch let error as URLError where error.code != .cancelled {
            throw DisplayError.unreachable
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if (200..<300).contains(status) { return data }
        if status == 401 { throw DisplayError.unpaired }
        struct Problem: Decodable {
            let error: String
        }
        // Tailscale answers by itself, without JSON, when the dashboard isn't running.
        guard let problem = try? JSONDecoder().decode(Problem.self, from: data) else { throw DisplayError.unreachable }
        throw DisplayError.message(problem.error)
    }

    private static func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        do {
            return try JSONDecoder().decode(type, from: data)
        } catch {
            throw DisplayError.message("The display said something this app doesn't understand. One of them may need an update.")
        }
    }
}

private extension URLRequest {
    mutating func setJSON(_ value: [String: Any]) throws {
        httpBody = try JSONSerialization.data(withJSONObject: value)
        setValue("application/json", forHTTPHeaderField: "Content-Type")
    }
}
