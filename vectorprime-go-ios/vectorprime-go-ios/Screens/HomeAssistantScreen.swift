import SwiftUI

/// The link to Home Assistant, and who answers when you talk to the display.
struct HomeAssistantScreen: View {
    @Environment(DisplayStore.self) private var store
    @State private var address = ""
    @State private var token = ""
    @State private var assistants: [Assistant] = []

    var body: some View {
        Page(title: "Home Assistant") {
            if let state = store.state {
                Note(state.home.status.words)
                    .padding(.bottom, 20)
                if state.home.status.state == "connected" {
                    voice(state.settings)
                }
                connection(state.settings)
            }
        }
        .task(id: store.state?.home.status.state) {
            guard store.state?.home.status.state == "connected" else { return }
            assistants = (try? await store.assistants()) ?? []
        }
    }

    @ViewBuilder private func voice(_ settings: DisplaySettings) -> some View {
        Text("Who answers")
            .font(.sectionTitle)
            .foregroundStyle(.ink)
        choice(nil, title: "Your preferred assistant", detail: "Whichever Home Assistant uses", chosen: settings.pipeline)
        ForEach(assistants) { assistant in
            choice(assistant.id, title: assistant.name, detail: nil, chosen: settings.pipeline)
        }
    }

    private func choice(_ id: String?, title: String, detail: String?, chosen: String?) -> some View {
        Button {
            store.change(.assistant(id))
        } label: {
            Row(title: title, detail: detail, symbol: "waveform") {
                if id == chosen {
                    Image(systemName: "checkmark")
                        .font(.body.weight(.semibold))
                        .foregroundStyle(.sage)
                }
            }
        }
        .buttonStyle(Springy())
        .accessibilityAddTraits(id == chosen ? .isSelected : [])
    }

    @ViewBuilder private func connection(_ settings: DisplaySettings) -> some View {
        Text(settings.hasToken ? "Change the connection" : "Connect")
            .font(.sectionTitle)
            .foregroundStyle(.ink)
            .padding(.top, 30)
            .padding(.bottom, 6)
        Note("In Home Assistant, open your profile, then Security, and create a long-lived access token. The display keeps it, and this phone doesn't.")
            .padding(.bottom, 14)
        VStack(spacing: 10) {
            TextField("http://homeassistant.local:8123", text: $address)
                .keyboardType(.URL)
                .textContentType(.URL)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .modifier(PaperField())
                .onAppear { address = settings.homeUrl }
            SecureField("Access token", text: $token)
                .modifier(PaperField())
            Button("Connect") {
                store.change(.homeAssistant(
                    address: address.trimmingCharacters(in: .whitespaces),
                    token: token.trimmingCharacters(in: .whitespacesAndNewlines)
                ))
                token = ""
            }
            .buttonStyle(MainButton())
            .disabled(address.isEmpty || token.isEmpty)
        }
    }
}

#Preview {
    NavigationStack { HomeAssistantScreen() }
        .environment(DisplayStore(sample: true))
}
