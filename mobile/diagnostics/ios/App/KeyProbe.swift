import CryptoKit
import Foundation
import Security

/// Asks this device what it can do. Each result is an observation, not a pass or fail.
/// Keys are throwaway, sign synthetic terms only and are deleted at once.
enum KeyProbe {
    private struct Status: Error {
        let code: OSStatus
    }

    static func run(signed: Signed) -> [String] {
        [
            // CryptoKit has no Secure Enclave type for Ed25519, so there is no call to try.
            "Ed25519 in the Secure Enclave: no platform API",
            "Ed25519 in app memory, stored in Keychain: " + observe { try ed25519(signed) },
            "P-256 in the Secure Enclave: " + observe(enclave),
        ]
    }

    private static func observe(_ body: () throws -> String) -> String {
        do {
            return try body()
        } catch let status as Status {
            return "unavailable: OSStatus \(status.code)"
        } catch {
            return "unavailable: \(type(of: error))"
        }
    }

    private static func ed25519(_ signed: Signed) throws -> String {
        let account: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: "org.huber.diagnostics.probe",
            kSecAttrAccount: "probe",
        ]
        SecItemDelete(account as CFDictionary)
        defer { SecItemDelete(account as CFDictionary) }
        var item = account
        item[kSecValueData] = Curve25519.Signing.PrivateKey().rawRepresentation
        item[kSecAttrAccessible] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        try succeed(SecItemAdd(item as CFDictionary, nil))
        var query = account
        query[kSecReturnData] = true
        var stored: CFTypeRef?
        try succeed(SecItemCopyMatching(query as CFDictionary, &stored))
        guard let raw = stored as? Data else { throw Status(code: errSecDecode) }

        let key = try Curve25519.Signing.PrivateKey(rawRepresentation: raw)
        let own = signed.terms.replacingOccurrences(
            of: signed.driver, with: key.publicKey.rawRepresentation.hex)
        let consent = Statement.consent(role: .driver)
        let text = try statementText(termsJson: own, statement: consent)
        let signature = try key.signature(for: Data(text.utf8))
        try verifyStatement(termsJson: own, statement: consent, signature: signature.hex)
        return "software key, signature accepted by Huber"
    }

    private static func enclave() throws -> String {
        guard SecureEnclave.isAvailable else { return "unavailable: no Secure Enclave" }
        let key = try SecureEnclave.P256.Signing.PrivateKey()
        let message = Data("huber diagnostic probe".utf8)
        let valid = key.publicKey.isValidSignature(try key.signature(for: message), for: message)
        return valid ? "created and signed, not usable for Holochain agent keys" : "signature failed"
    }

    private static func succeed(_ code: OSStatus) throws {
        if code != errSecSuccess { throw Status(code: code) }
    }
}

extension Data {
    fileprivate var hex: String { map { String(format: "%02x", $0) }.joined() }
}
