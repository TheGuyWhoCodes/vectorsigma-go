import SwiftUI

/// Where the forecast is for, and in which units.
struct WeatherScreen: View {
    @Environment(DisplayStore.self) private var store
    @State private var text = ""
    @State private var places: [Place]?
    @State private var problem: String?
    @State private var isSearching = false
    @FocusState private var isTyping: Bool

    var body: some View {
        Page(title: "Weather") {
            if let settings = store.state?.settings {
                Note(settings.place.map { "Showing \($0.name)." } ?? "Search for a town to see its weather on the display.")
                    .padding(.bottom, 16)
                TextField("Town or postal code", text: $text)
                    .textInputAutocapitalization(.words)
                    .autocorrectionDisabled()
                    .submitLabel(.search)
                    .focused($isTyping)
                    .onSubmit(search)
                    .modifier(PaperField())
                results
                Text("Units")
                    .font(.sectionTitle)
                    .foregroundStyle(.ink)
                    .padding(.top, 30)
                    .padding(.bottom, 10)
                Picker("Units", selection: Binding(get: { settings.units }, set: { store.change(.units($0)) })) {
                    Text("Fahrenheit").tag("fahrenheit")
                    Text("Celsius").tag("celsius")
                }
                .pickerStyle(.segmented)
            }
        }
    }

    @ViewBuilder private var results: some View {
        if isSearching {
            ProgressView()
                .frame(maxWidth: .infinity)
                .padding(20)
        } else if let problem {
            Note(problem)
                .padding(.top, 14)
        } else if let places {
            if places.isEmpty {
                Note("No match. Try just the town's name.")
                    .padding(.top, 14)
            }
            ForEach(places, id: \.self) { place in
                Button {
                    store.change(.place(place))
                    self.places = nil
                    text = ""
                } label: {
                    Row(title: place.name, symbol: "mappin.and.ellipse") { EmptyView() }
                }
                .buttonStyle(Springy())
            }
        }
    }

    private func search() {
        let query = text.trimmingCharacters(in: .whitespaces)
        guard query.count >= 2 else { return }
        isTyping = false
        isSearching = true
        problem = nil
        Task {
            do { places = try await store.places(matching: query) } catch { problem = error.localizedDescription }
            isSearching = false
        }
    }
}

#Preview {
    NavigationStack { WeatherScreen() }
        .environment(DisplayStore(sample: true))
}
