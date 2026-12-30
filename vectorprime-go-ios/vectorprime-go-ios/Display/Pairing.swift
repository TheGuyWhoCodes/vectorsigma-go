import Foundation
import Security

/// A display this phone may control. It lives in the Keychain, on this phone only.
nonisolated struct Pairing: Codable, Equatable, Sendable {
    var id: String
    var key: String
    var address: URL
}

/// What the display's QR code holds.
struct PairingLink: Identifiable, Equatable {
    let address: URL
    let code: String

    var id: String { code }
    var host: String { address.host() ?? address.absoluteString }

    init?(_ text: String) {
        guard let link = URL(string: text.trimmingCharacters(in: .whitespacesAndNewlines)) else { return nil }
        self.init(link)
    }

    init?(_ link: URL) {
        guard
            link.scheme == "vectorsigma", link.host() == "pair",
            let items = URLComponents(url: link, resolvingAgainstBaseURL: false)?.queryItems,
            let code = items.first(where: { $0.name == "code" })?.value, !code.isEmpty,
            let address = items.first(where: { $0.name == "url" })?.value.flatMap({ URL(string: $0) }),
            let host = address.host()
        else { return nil }
        // Anything beyond this computer has to be encrypted. Plain HTTP is for the Simulator.
        let isLocal = address.scheme == "http" && ["127.0.0.1", "localhost"].contains(host)
        guard address.scheme == "https" || isLocal else { return nil }
        self.address = address
        self.code = code
    }
}

enum PairingStore {
    private static let query: [CFString: Any] = [
        kSecClass: kSecClassGenericPassword,
        kSecAttrService: "vector-sigma-display",
        kSecAttrAccount: "pairing",
    ]

    static func load() -> Pairing? {
        var search = query
        search[kSecReturnData] = true
        var found: CFTypeRef?
        guard SecItemCopyMatching(search as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
        return try? JSONDecoder().decode(Pairing.self, from: data)
    }

    static func save(_ pairing: Pairing) throws {
        clear()
        var item = query
        item[kSecValueData] = try JSONEncoder().encode(pairing)
        item[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else {
            throw DisplayError.message("This phone couldn't save the key. Try pairing again.")
        }
    }

    static func clear() {
        SecItemDelete(query as CFDictionary)
    }
}
