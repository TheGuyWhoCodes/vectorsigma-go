import Foundation

/// One thing to change on the display: what to send, and what it will look like once it's done.
struct Change {
    enum Section: String {
        case settings, system
    }

    let section: Section
    let fields: [String: Any]
    let apply: (inout DeviceState) -> Void
    /// Tells a newer change to the same thing from an older one.
    let stamp = UUID()

    /// Changes to the same fields replace each other while they wait.
    var id: String { section.rawValue + fields.keys.sorted().joined(separator: ",") }

    private static func setting(_ field: String, _ value: Any?, _ apply: @escaping (inout DisplaySettings) -> Void) -> Change {
        Change(section: .settings, fields: [field: value ?? NSNull()]) { apply(&$0.settings) }
    }

    private static func system(_ field: String, _ value: Bool, _ apply: @escaping (inout SystemState) -> Void) -> Change {
        Change(section: .system, fields: [field: value]) { apply(&$0.system) }
    }

    static func brightness(_ value: Int) -> Change { setting("brightness", value) { $0.brightness = value } }
    static func volume(_ value: Int) -> Change { setting("volume", value) { $0.volume = value } }
    static func dimAtNight(_ on: Bool) -> Change { setting("dimAtNight", on) { $0.dimAtNight = on } }
    static func units(_ units: String) -> Change { setting("units", units) { $0.units = units } }
    static func assistant(_ id: String?) -> Change { setting("pipeline", id) { $0.pipeline = id } }
    static func lights(_ ids: [String]?) -> Change { setting("lights", ids) { $0.lights = ids } }

    static func name(_ name: String) -> Change {
        Change(section: .settings, fields: ["name": name]) {
            $0.settings.name = name
            $0.device.name = name
        }
    }

    static func place(_ place: Place) -> Change {
        let value: [String: Any] = ["name": place.name, "latitude": place.latitude, "longitude": place.longitude]
        return setting("place", value) { $0.place = place }
    }

    /// The address and token go together, so the saved token can't be sent somewhere new.
    static func homeAssistant(address: String, token: String) -> Change {
        Change(section: .settings, fields: ["homeUrl": address, "token": token]) {
            $0.settings.homeUrl = address
            $0.settings.hasToken = true
        }
    }

    static func screenOn(_ on: Bool) -> Change { system("screenOn", on) { $0.screenOn = on } }
    static func micMuted(_ muted: Bool) -> Change { system("micMuted", muted) { $0.micMuted = muted } }
    static func bluetooth(_ on: Bool) -> Change { system("bluetooth", on) { $0.bluetooth = on } }
}

enum DisplayCommand: String {
    case home = "v1/home"
    case restartDashboard = "v1/restart"
    case reboot = "v1/system/reboot"
    case shutDown = "v1/system/shutdown"
    case installUpdates = "v1/system/updates"
}
