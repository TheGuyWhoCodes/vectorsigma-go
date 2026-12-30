import Foundation

// What the display tells us. API.md in the dashboard folder describes each field.

nonisolated struct DeviceState: Codable, Equatable, Sendable {
    var device: DeviceInfo
    var settings: DisplaySettings
    var home: HomeState
    var weather: WeatherSummary
    var system: SystemState
    /// Nil when the dashboard is older than its timers.
    var timers: [DisplayTimer]?
}

nonisolated struct DeviceInfo: Codable, Equatable, Sendable {
    var name: String
    var version: String
}

nonisolated struct DisplaySettings: Codable, Equatable, Sendable {
    var name: String
    var brightness: Int
    var dimAtNight: Bool
    var volume: Int
    var place: Place?
    var units: String
    var homeUrl: String
    var hasToken: Bool
    /// The voice assistant's id, or nil for Home Assistant's preferred one.
    var pipeline: String?
    /// Ids of the lights to show, or nil for all of them.
    var lights: [String]?
}

nonisolated struct Place: Codable, Hashable, Sendable {
    var name: String
    var latitude: Double
    var longitude: Double

    /// "Boulder", from "Boulder, Colorado, United States".
    var town: String { name.split(separator: ",").first.map(String.init) ?? name }
}

nonisolated struct HomeState: Codable, Equatable, Sendable {
    var status: HomeStatus
    var lights: [Light]
}

nonisolated struct HomeStatus: Codable, Equatable, Sendable {
    /// demo, connecting, connected or error.
    var state: String
    var message: String?
}

nonisolated struct Light: Codable, Equatable, Identifiable, Sendable {
    var id: String
    var name: String
    var on: Bool
    var brightness: Double
    var available: Bool
}

nonisolated struct WeatherSummary: Codable, Equatable, Sendable {
    /// no-place, loading, ready or error.
    var state: String
    var temperature: Double?
    var code: Int?
}

nonisolated struct SystemState: Codable, Equatable, Sendable {
    /// The controls that only pretend on this device.
    var simulated: [String]
    var micMuted: Bool
    var screenOn: Bool
    var bluetooth: Bool
    var wifi: WifiReading?
    var temperature: Double?
    var battery: BatteryReading?
    var storage: StorageReading?
    var updates: Int?

    func pretends(_ control: String) -> Bool { simulated.contains(control) }
}

nonisolated struct WifiReading: Codable, Equatable, Sendable {
    var network: String
    var signal: Double
}

nonisolated struct BatteryReading: Codable, Equatable, Sendable {
    var percent: Double
    var charging: Bool
}

/// In gigabytes.
nonisolated struct StorageReading: Codable, Equatable, Sendable {
    var free: Double
    var total: Double
}

nonisolated struct Assistant: Codable, Identifiable, Hashable, Sendable {
    var id: String
    var name: String
}
