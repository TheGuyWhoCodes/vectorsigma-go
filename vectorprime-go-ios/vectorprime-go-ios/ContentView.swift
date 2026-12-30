import Accessibility
import SwiftUI

struct ContentView: View {
    @Environment(DisplayStore.self) private var store
    @Environment(\.scenePhase) private var phase

    /// Listening starts over when the display changes, and stops while the app is away.
    private nonisolated struct Listening: Equatable {
        var pairing: String?
        var isActive: Bool
    }

    var body: some View {
        Group {
            if store.pairing != nil || store.isSample {
                HomeScreen()
            } else {
                WelcomeScreen()
            }
        }
        .animation(.easeInOut(duration: 0.35), value: store.pairing)
        .animation(.easeInOut(duration: 0.35), value: store.isSample)
        .task(id: Listening(pairing: store.pairing?.id, isActive: phase == .active)) {
            if phase == .active { await store.follow() }
        }
        .overlay(alignment: .bottom) { notice }
        .animation(.spring(duration: 0.35), value: store.notice)
        .alert(
            "Pair with this display?",
            isPresented: Binding(get: { store.invitation != nil }, set: { if !$0 { store.invitation = nil } }),
            presenting: store.invitation
        ) { link in
            Button("Pair") {
                Task {
                    do { try await store.pair(with: link) } catch { store.notice = error.localizedDescription }
                }
            }
            Button("Cancel", role: .cancel) {}
        } message: { link in
            Text(
                store.pairing == nil
                    ? "It's at \(link.host). Only go on if that's your display."
                    : "It's at \(link.host). It takes the place of the display you have now. Only go on if it's yours."
            )
        }
    }

    @ViewBuilder private var notice: some View {
        if let text = store.notice {
            Text(text)
                .font(.subheadline)
                .foregroundStyle(.paper)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 20)
                .padding(.vertical, 14)
                .background(.ink, in: .rect(cornerRadius: 22))
                .padding(.horizontal, 24)
                .padding(.bottom, 12)
                .transition(.move(edge: .bottom).combined(with: .opacity))
                .onTapGesture { store.notice = nil }
                .accessibilityAddTraits(.isStaticText)
                .task(id: text) {
                    AccessibilityNotification.Announcement(text).post()
                    try? await Task.sleep(for: .seconds(5))
                    if !Task.isCancelled { store.notice = nil }
                }
        }
    }
}

#Preview("Home") {
    ContentView()
        .environment(DisplayStore(sample: true))
}

#Preview("Welcome") {
    WelcomeScreen()
        .environment(DisplayStore(sample: true))
}
