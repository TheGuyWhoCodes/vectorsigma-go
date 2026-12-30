import SwiftUI

/// The device itself: its name, its readings, and turning it off.
struct DeviceScreen: View {
    @Environment(DisplayStore.self) private var store
    @State private var name = ""
    @State private var asking: Question?

    private enum Question: String, Identifiable {
        case reboot, shutDown, forget

        var id: String { rawValue }
    }

    var body: some View {
        Page(title: "Device") {
            if let state = store.state {
                TextField("Name", text: $name)
                    .submitLabel(.done)
                    .onSubmit { rename(from: state.settings.name) }
                    .modifier(PaperField())
                    .onAppear { name = state.settings.name }
                    .padding(.bottom, 16)
                if !state.system.simulated.isEmpty {
                    Note("Things marked pretend aren't connected to the hardware yet. Their readings are made up.")
                        .padding(.bottom, 8)
                }
                readings(state.system)
                Text("Power")
                    .font(.sectionTitle)
                    .foregroundStyle(.ink)
                    .padding(.top, 30)
                power(state.system)
            }
        }
        .confirmationDialog(
            question(for: asking ?? .reboot).title,
            isPresented: Binding(get: { asking != nil }, set: { if !$0 { asking = nil } }),
            titleVisibility: .visible,
            presenting: asking
        ) { asked in
            Button(question(for: asked).action, role: .destructive) { carryOut(asked) }
        } message: { asked in
            Text(question(for: asked).message)
        }
    }

    // MARK: Readings

    @ViewBuilder private func readings(_ system: SystemState) -> some View {
        reading(
            "wifi", system.wifi?.network ?? "Unknown network",
            system.wifi.map { $0.signal >= 60 ? "Strong signal" : $0.signal >= 30 ? "Fair signal" : "Weak signal" } ?? "Wi-Fi",
            symbol: "wifi", system
        )
        reading(
            "temperature", system.temperature.map { "\(Int($0.rounded()))°C" } ?? "Unknown", "Temperature",
            symbol: "thermometer.medium", system
        )
        reading(
            "battery", system.battery.map { "\(Int($0.percent.rounded()))%" } ?? "No battery",
            system.battery.map { $0.charging ? "Battery, charging" : "Battery" } ?? "Runs from the wall",
            symbol: "battery.75percent", system
        )
        reading(
            "storage", system.storage.map { "\(Int($0.free)) GB free" } ?? "Unknown",
            system.storage.map { "Of \(Int($0.total)) GB" } ?? "Storage",
            symbol: "internaldrive", system
        )
        Toggle(isOn: Binding(get: { system.bluetooth }, set: { store.change(.bluetooth($0)) })) {
            Row(title: "Bluetooth", symbol: "antenna.radiowaves.left.and.right") {
                if system.pretends("bluetooth") { PretendTag() }
            }
        }
        .tint(.sage)
        updates(system)
    }

    private func reading(_ control: String, _ title: String, _ detail: String, symbol: String, _ system: SystemState) -> some View {
        Row(title: title, detail: detail, symbol: symbol) {
            if system.pretends(control) { PretendTag() }
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private func updates(_ system: SystemState) -> some View {
        let count = system.updates ?? 0
        Button {
            Task { await store.run(.installUpdates, done: "Installing updates. This can take a while.") }
        } label: {
            Row(
                title: count == 0 ? "Up to date" : count == 1 ? "1 update" : "\(count) updates",
                detail: count == 0 ? nil : "Tap to install",
                symbol: "arrow.down.circle"
            ) {
                if system.pretends("updates") { PretendTag() }
            }
        }
        .buttonStyle(Springy())
        .disabled(count == 0)
    }

    // MARK: Power

    @ViewBuilder private func power(_ system: SystemState) -> some View {
        Button {
            Task { await store.run(.restartDashboard, done: "Restarting. It'll be back in a few seconds.") }
        } label: {
            Row(title: "Restart the dashboard", detail: "Takes a few seconds", symbol: "arrow.clockwise") { EmptyView() }
        }
        .buttonStyle(Springy())
        ask(.reboot, title: "Restart the device", detail: "Takes about a minute", symbol: "arrow.triangle.2.circlepath", system.pretends("reboot"))
        ask(.shutDown, title: "Shut down", detail: "Its own button turns it back on", symbol: "power", system.pretends("shutDown"))
        ask(.forget, title: store.isSample ? "Leave the sample" : "Forget this display", detail: nil, symbol: "hand.wave", false)
    }

    private func ask(_ question: Question, title: String, detail: String?, symbol: String, _ pretends: Bool) -> some View {
        Button {
            asking = question
        } label: {
            Row(title: title, detail: detail, symbol: symbol) {
                if pretends { PretendTag() }
            }
        }
        .buttonStyle(Springy())
    }

    private func question(for asked: Question) -> (title: String, action: String, message: String) {
        switch asked {
        case .reboot:
            ("Restart the device?", "Restart", "The screen goes dark for about a minute.")
        case .shutDown:
            ("Shut it down?", "Shut down", "Someone has to press its power button to turn it back on. You can't do that from here.")
        case .forget where store.isSample:
            ("Leave the sample?", "Leave", "You can come back to it any time.")
        case .forget:
            ("Forget this display?", "Forget", "To use it again, you'll need to scan a new code on the display.")
        }
    }

    private func carryOut(_ asked: Question) {
        Task {
            switch asked {
            case .reboot: await store.run(.reboot, done: "Restarting the device.")
            case .shutDown: await store.run(.shutDown, done: "Shutting down. Good night.")
            case .forget where store.isSample: store.stopSample()
            case .forget: await store.unpair()
            }
        }
    }

    private func rename(from old: String) {
        let new = name.trimmingCharacters(in: .whitespaces)
        if new.isEmpty {
            name = old
        } else if new != old {
            store.change(.name(String(new.prefix(40))))
        }
    }
}

#Preview {
    NavigationStack { DeviceScreen() }
        .environment(DisplayStore(sample: true))
}
