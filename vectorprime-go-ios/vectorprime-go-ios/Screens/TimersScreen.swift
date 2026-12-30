import SwiftUI

/// The display's timers, and starting a new one.
struct TimersScreen: View {
    @Environment(DisplayStore.self) private var store
    @State private var hours = 0
    @State private var minutes = 10
    @State private var label = ""

    private var seconds: Int { hours * 3600 + minutes * 60 }

    var body: some View {
        Page(title: "Timers") {
            let timers = store.state?.timers ?? []
            VStack(spacing: 12) {
                ForEach(timers.done) { TimerDoneCard(timer: $0) }
                ForEach(timers.waiting) { TimerJar(timer: $0) }
            }
            .animation(.spring(duration: 0.35), value: timers.map(\.id))
            if timers.isEmpty {
                Note("Nothing running. A timer you start here shows and rings on the display.")
            }
            Text("Start one")
                .font(.sectionTitle)
                .foregroundStyle(.ink)
                .padding(.top, 28)
                .padding(.bottom, 10)
            TextField("What's it for? (optional)", text: $label)
                .submitLabel(.done)
                .modifier(PaperField())
            HStack(spacing: 0) {
                wheel("Hours", $hours, 0...23, unit: "hr")
                wheel("Minutes", $minutes, 0...59, unit: "min")
            }
            .frame(height: 150)
            Button("Start on the display") { start() }
                .buttonStyle(MainButton())
                .disabled(seconds == 0 || store.connection == .lost)
        }
    }

    private func wheel(_ name: String, _ value: Binding<Int>, _ range: ClosedRange<Int>, unit: String) -> some View {
        Picker(name, selection: value) {
            ForEach(range, id: \.self) { Text("\($0) \(unit)").tag($0) }
        }
        .pickerStyle(.wheel)
    }

    private func start() {
        let words = String(label.trimmingCharacters(in: .whitespacesAndNewlines).prefix(40))
        let action = TimerAction.start(seconds: seconds, label: words.isEmpty ? nil : words)
        label = ""
        Task { await store.timer(action) }
    }
}

/// A timer still going. Time drains it, like the sliders in reverse.
struct TimerJar: View {
    @Environment(DisplayStore.self) private var store
    let timer: DisplayTimer

    var body: some View {
        TimelineView(.periodic(from: .now, by: timer.isPaused ? 3600 : 0.5)) { context in
            HStack(spacing: 6) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(timer.isPaused ? "\(timer.name), paused" : timer.name)
                        .font(.footnote.weight(.medium))
                        .lineLimit(1)
                    Text(timer.countdown(at: context.date))
                        .font(.title.weight(.medium))
                        .monospacedDigit()
                }
                .accessibilityElement(children: .combine)
                Spacer(minLength: 4)
                button("Add a minute to \(timer.name)", "goforward.60", .add(id: timer.id, seconds: 60))
                button(
                    timer.isPaused ? "Resume \(timer.name)" : "Pause \(timer.name)",
                    timer.isPaused ? "play.fill" : "pause.fill", .pause(id: timer.id, !timer.isPaused)
                )
                button("Cancel \(timer.name)", "xmark", .stop(id: timer.id))
            }
            .foregroundStyle(.ink)
            .padding(.leading, 18)
            .padding(.trailing, 10)
            .padding(.vertical, 12)
            .background {
                GeometryReader { space in
                    Rectangle()
                        .fill(timer.isPaused ? Color.hairline : Color.softHoney)
                        .frame(width: space.size.width * timer.share(at: context.date))
                }
            }
        }
        .background(.wash)
        .clipShape(.rect(cornerRadius: 22))
        .disabled(store.connection == .lost)
        .opacity(store.connection == .lost ? 0.4 : 1)
    }

    private func button(_ name: String, _ symbol: String, _ action: TimerAction) -> some View {
        Button {
            Task { await store.timer(action) }
        } label: {
            Image(systemName: symbol)
                .font(.body.weight(.medium))
                .frame(width: 44, height: 44)
                .background(Color.paper.opacity(0.65), in: .circle)
        }
        .buttonStyle(Springy())
        .accessibilityLabel(name)
    }
}

/// One that has gone off, and rings on the display until someone answers it.
struct TimerDoneCard: View {
    @Environment(DisplayStore.self) private var store
    let timer: DisplayTimer

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(timer.label.map { "Time's up for \($0)" } ?? "Time's up: \(timer.name)")
                .font(.sectionTitle)
            HStack(spacing: 10) {
                Button("Stop") { Task { await store.timer(.stop(id: timer.id)) } }
                    .buttonStyle(MainButton())
                Button {
                    Task { await store.timer(.add(id: timer.id, seconds: 60)) }
                } label: {
                    Text("1 more minute")
                        .font(.body.weight(.semibold))
                        .frame(maxWidth: .infinity, minHeight: 54)
                        .background(Color.paper.opacity(0.65), in: .capsule)
                }
                .buttonStyle(Springy())
            }
        }
        .foregroundStyle(.ink)
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.softHoney, in: .rect(cornerRadius: 22))
        .disabled(store.connection == .lost)
    }
}

#Preview {
    NavigationStack { TimersScreen() }
        .environment(DisplayStore(sample: true))
}
