import Foundation

extension DeviceState {
    /// A display to look around with, and for previews.
    static var sample: DeviceState { DeviceState(
        device: DeviceInfo(name: "Kitchen", version: "0.1.0"),
        settings: DisplaySettings(
            name: "Kitchen",
            brightness: 85,
            dimAtNight: true,
            volume: 45,
            place: Place(name: "Boulder, Colorado", latitude: 40.01, longitude: -105.27),
            units: "fahrenheit",
            homeUrl: "http://homeassistant.local:8123",
            hasToken: true,
            pipeline: "hermes",
            lights: nil
        ),
        home: HomeState(
            status: HomeStatus(state: "connected"),
            lights: [
                Light(id: "light.kitchen", name: "Kitchen", on: true, brightness: 80, available: true),
                Light(id: "light.counter", name: "Under cabinet", on: true, brightness: 35, available: true),
                Light(id: "light.living_room", name: "Living room", on: false, brightness: 0, available: true),
                Light(id: "light.porch", name: "Porch", on: false, brightness: 0, available: true),
            ]
        ),
        weather: WeatherSummary(state: "ready", temperature: 44, code: 2),
        system: SystemState(
            simulated: ["bluetooth", "wifi", "temperature", "battery", "updates", "installUpdates", "reboot", "shutDown"],
            micMuted: false,
            screenOn: true,
            bluetooth: false,
            wifi: WifiReading(network: "Pretend Wi-Fi", signal: 80),
            temperature: 41,
            battery: BatteryReading(percent: 82, charging: true),
            storage: StorageReading(free: 62, total: 128),
            updates: 2
        ),
        timers: [
            DisplayTimer(
                id: "pasta", label: "pasta", length: 540, state: "running",
                endsAt: (Date.now.timeIntervalSince1970 + 400) * 1000, left: nil
            ),
        ]
    ) }
}
