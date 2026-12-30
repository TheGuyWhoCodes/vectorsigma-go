import Foundation

enum Sky {
    /// World Meteorological Organization weather codes, in everyday words.
    static func words(for code: Int?) -> String {
        switch code ?? -1 {
        case 0: "Clear"
        case 1: "Mostly clear"
        case 2: "Partly cloudy"
        case 3: "Overcast"
        case 45, 48: "Foggy"
        case 51...55: "Drizzling"
        case 56, 57, 66, 67: "Icy rain"
        case 61...65, 80...82: "Raining"
        case 71...77, 85, 86: "Snowing"
        case 95...: "Stormy"
        default: "Unsettled"
        }
    }
}

extension HomeStatus {
    var words: String {
        switch state {
        case "connected": "Connected"
        case "connecting": "Connecting"
        case "demo": "Not set up yet"
        default: message ?? "Something's wrong"
        }
    }
}
