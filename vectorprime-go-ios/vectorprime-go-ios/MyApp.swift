import SwiftUI

@main struct MyApp: App {
    @State private var store = DisplayStore()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(store)
                .preferredColorScheme(.light)
                // The camera app opens pairing codes this way. They could come from anywhere, so ask first.
                .onOpenURL { url in
                    if let link = PairingLink(url) {
                        store.invitation = link
                    } else {
                        store.notice = "That isn't a pairing link from a display."
                    }
                }
        }
    }
}
