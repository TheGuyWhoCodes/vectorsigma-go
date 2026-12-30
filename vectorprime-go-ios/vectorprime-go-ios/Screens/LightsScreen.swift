import SwiftUI

/// Which lights the display shows.
struct LightsScreen: View {
    @Environment(DisplayStore.self) private var store

    var body: some View {
        Page(title: "Lights") {
            if let state = store.state, !state.home.lights.isEmpty {
                Note("Choose the ones to show on the display.")
                    .padding(.bottom, 8)
                ForEach(state.home.lights) { light in
                    let isShown = state.settings.lights?.contains(light.id) ?? true
                    Toggle(isOn: Binding(get: { isShown }, set: { show(light, $0, in: state) })) {
                        Row(title: light.name, detail: describe(light), symbol: light.on ? "lightbulb.fill" : "lightbulb") {
                            EmptyView()
                        }
                    }
                    .tint(.sage)
                }
            } else {
                Note("The display doesn't know any lights yet. Connect Home Assistant first.")
            }
        }
    }

    private func show(_ light: Light, _ isShown: Bool, in state: DeviceState) {
        let all = state.home.lights.map(\.id)
        var chosen = state.settings.lights ?? all
        chosen.removeAll { $0 == light.id }
        if isShown { chosen.append(light.id) }
        // Showing every light includes ones added later.
        store.change(.lights(all.allSatisfy { chosen.contains($0) } ? nil : chosen))
    }

    private func describe(_ light: Light) -> String {
        if !light.available { return "Not responding" }
        if !light.on { return "Off" }
        return light.brightness > 0 ? "On, \(Int(light.brightness.rounded()))%" : "On"
    }
}

#Preview {
    NavigationStack { LightsScreen() }
        .environment(DisplayStore(sample: true))
}
