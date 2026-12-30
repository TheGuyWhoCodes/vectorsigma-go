import SwiftUI

/// The device on top, and everything you can do to it below.
struct HomeScreen: View {
    @Environment(DisplayStore.self) private var store

    private nonisolated enum Destination: Hashable {
        case timers, lights, weather, homeAssistant, device
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                header
                    .padding(.horizontal, 24)
                    .padding(.top, 10)
                DeviceStage(look: look, mood: mood)
                    .containerRelativeFrame(.vertical) { height, _ in height * 0.33 }
                controls
            }
            .background(Color.paper)
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(for: Destination.self) { destination in
                switch destination {
                case .timers: TimersScreen()
                case .lights: LightsScreen()
                case .weather: WeatherScreen()
                case .homeAssistant: HomeAssistantScreen()
                case .device: DeviceScreen()
                }
            }
        }
        .task(id: Watching(state: store.state, isLive: store.connection == .live)) { await store.watchScreen() }
    }

    /// The picture is fetched again as soon as something changes.
    private nonisolated struct Watching: Equatable {
        var state: DeviceState?
        var isLive: Bool
    }

    // MARK: Top

    private var header: some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 4) {
                Text(store.state?.device.name ?? "Your display")
                    .font(.pageTitle)
                    .foregroundStyle(.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .accessibilityAddTraits(.isHeader)
                Text(status)
                    .font(.subheadline)
                    .foregroundStyle(.stone)
                    .contentTransition(.opacity)
                    .animation(.default, value: status)
            }
            Spacer()
            if store.isSample {
                Button("Pair yours") { store.stopSample() }
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(.ink)
                    .underline()
                    .padding(.top, 10)
            }
        }
    }

    private var status: String {
        guard let state = store.state else {
            return store.connection == .lost ? "Can't reach it. Still trying" : "Getting in touch"
        }
        if store.connection == .lost {
            guard let heard = store.lastHeard else { return "Can't reach it. Still trying" }
            return "Out of reach since \(heard.formatted(date: .omitted, time: .shortened))"
        }
        if !state.system.screenOn { return "Asleep" }
        if state.weather.state == "ready", let degrees = state.weather.temperature {
            let sky = Sky.words(for: state.weather.code).lowercased()
            let town = state.settings.place.map { " in \($0.town)" } ?? ""
            return "\(Int(degrees.rounded()))° and \(sky)\(town)"
        }
        return "Awake"
    }

    private var look: DeviceRig.Look {
        guard let state = store.state else { return .init() }
        // While the backlight is pretend, the picture itself arrives already dimmed.
        let isAlreadyDim = store.picture != nil && state.system.pretends("backlight")
        return .init(
            picture: store.picture,
            isAsleep: !state.system.screenOn,
            light: isAlreadyDim ? 1 : CGFloat(state.settings.brightness) / 100
        )
    }

    private var mood: DeviceStage.Mood {
        if store.connection == .lost { return .lost }
        guard let state = store.state else { return .hello }
        return state.system.screenOn ? .weather(code: state.weather.code) : .asleep
    }

    // MARK: Bottom

    @ViewBuilder private var controls: some View {
        ScrollView {
            if let state = store.state {
                VStack(spacing: 12) {
                    ForEach((state.timers ?? []).done) { TimerDoneCard(timer: $0) }
                    Group {
                        quickButtons(state)
                            .padding(.bottom, 8)
                        JarSlider(
                            title: "Brightness", symbol: "sun.max", tint: .softHoney,
                            range: 10...100, value: state.settings.brightness
                        ) { store.change(.brightness($0)) }
                        JarSlider(
                            title: "Voice", symbol: "speaker.wave.2", tint: .softSage,
                            range: 0...100, value: state.settings.volume
                        ) { store.change(.volume($0)) }
                    }
                    .disabled(store.connection == .lost)
                    .opacity(store.connection == .lost ? 0.4 : 1)
                    // These stay open, so a display that's gone for good can still be forgotten.
                    sections(state)
                }
                .padding(.horizontal, 24)
                .padding(.top, 14)
                .padding(.bottom, 32)
            } else {
                missing
            }
        }
        .scrollBounceBehavior(.basedOnSize)
    }

    private func quickButtons(_ state: DeviceState) -> some View {
        let isAwake = state.system.screenOn
        let isMuted = state.system.micMuted
        return HStack(alignment: .top, spacing: 4) {
            QuickButton(title: isAwake ? "Sleep" : "Wake", symbol: isAwake ? "moon" : "moon.zzz.fill", isOn: !isAwake) {
                store.change(.screenOn(!isAwake))
            }
            QuickButton(title: isMuted ? "Muted" : "Mute", symbol: isMuted ? "mic.slash.fill" : "mic", isOn: isMuted) {
                store.change(.micMuted(!isMuted))
            }
            QuickButton(title: "Go home", symbol: "house") {
                Task { await store.run(.home, done: "Back on the home screen.") }
            }
            QuickButton(title: "Dim nights", symbol: "sunset", isOn: state.settings.dimAtNight) {
                store.change(.dimAtNight(!state.settings.dimAtNight))
            }
        }
    }

    private func sections(_ state: DeviceState) -> some View {
        VStack(spacing: 0) {
            if let timers = state.timers {
                NavigationLink(value: Destination.timers) {
                    TimelineView(.periodic(from: .now, by: timers.waiting.isEmpty ? 3600 : 0.5)) { context in
                        Row(title: "Timers", detail: timersDetail(timers, at: context.date), symbol: "timer")
                    }
                }
            }
            NavigationLink(value: Destination.lights) {
                Row(title: "Lights", detail: lightsDetail(state), symbol: "lightbulb")
            }
            NavigationLink(value: Destination.weather) {
                Row(title: "Weather", detail: state.settings.place?.name ?? "Choose a place", symbol: "cloud.sun")
            }
            NavigationLink(value: Destination.homeAssistant) {
                Row(title: "Home Assistant", detail: state.home.status.words, symbol: "waveform")
            }
            NavigationLink(value: Destination.device) {
                Row(title: "Device", detail: "Name, updates, restart", symbol: "cpu")
            }
        }
        .buttonStyle(Springy())
    }

    private func timersDetail(_ timers: [DisplayTimer], at now: Date) -> String {
        guard let next = timers.waiting.first else { return "None running" }
        let others = timers.waiting.count - 1
        let time = "\(next.name), \(next.countdown(at: now)) left"
        return others == 0 ? time : "\(time), and \(others) more"
    }

    private func lightsDetail(_ state: DeviceState) -> String {
        let known = state.home.lights.map(\.id)
        let count = state.settings.lights.map { chosen in known.filter { chosen.contains($0) }.count } ?? known.count
        return count == 0 ? "None on the display" : "\(count) on the display"
    }

    @ViewBuilder private var missing: some View {
        VStack(spacing: 14) {
            if store.connection == .lost {
                Note("Check that the dashboard is running, and that Tailscale is on, both there and on this phone.")
                    .multilineTextAlignment(.center)
                Button("Forget this display") { Task { await store.unpair() } }
                    .font(.subheadline)
                    .foregroundStyle(.ink)
                    .underline()
            } else {
                ProgressView()
            }
        }
        .frame(maxWidth: .infinity)
        .padding(40)
    }
}

#Preview {
    HomeScreen()
        .environment(DisplayStore(sample: true))
}
