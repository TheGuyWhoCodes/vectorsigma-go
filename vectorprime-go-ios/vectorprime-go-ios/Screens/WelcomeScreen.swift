import SwiftUI
import UIKit

/// The first thing you see: the device, and how to get in touch with it.
struct WelcomeScreen: View {
    @Environment(DisplayStore.self) private var store
    @State private var isScanning = false
    @State private var isPairing = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                DeviceStage(look: .init(), mood: .hello)
                    .containerRelativeFrame(.vertical) { height, _ in height * 0.4 }
                VStack(alignment: .leading, spacing: 14) {
                    Text("Say hello to\nyour display")
                        .font(.system(size: 40, weight: .medium, design: .serif))
                        .foregroundStyle(.ink)
                        .accessibilityAddTraits(.isHeader)
                    Text("On the display, open Settings, find Phone app, and press Pair a phone. Then scan the code it shows.")
                        .foregroundStyle(.stone)
                    VStack(spacing: 4) {
                        Button(isPairing ? "Pairing" : "Scan the code") { isScanning = true }
                            .buttonStyle(MainButton())
                        Button("Paste a pairing link", action: paste)
                            .frame(minHeight: 48)
                        Button("Look around first") { store.startSample() }
                            .frame(minHeight: 48)
                    }
                    .disabled(isPairing)
                    .foregroundStyle(.ink)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 14)
                }
                .padding(.horizontal, 24)
                .padding(.top, 24)
            }
            .padding(.bottom, 24)
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(Color.paper)
        .sheet(isPresented: $isScanning) {
            ScannerScreen { link in
                isScanning = false
                pair(with: link)
            }
        }
    }

    private func paste() {
        guard let text = UIPasteboard.general.string, let link = PairingLink(text) else {
            store.notice = "Copy the link under the display's code first."
            return
        }
        // A copied link could have come from anywhere, so it gets a question first.
        store.invitation = link
    }

    private func pair(with link: PairingLink) {
        isPairing = true
        Task {
            do { try await store.pair(with: link) } catch { store.notice = error.localizedDescription }
            isPairing = false
        }
    }
}
