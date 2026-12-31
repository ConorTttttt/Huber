import Foundation

struct Golden: Decodable {
    let terms, digest: String
}

struct Signed: Decodable {
    struct Parts: Decodable {
        let passenger, driver: String
    }
    let terms, digest, authority, driver, evidenceJson: String
    let evidence: Parts
}

struct Check {
    let name: String
    let passed: Bool
    let detail: String
}

/// Checks that need only the Rust library. Same list as the Android client.
enum Diagnostics {
    private struct Failed: Error {}

    static func run(golden: Golden, signed: Signed) -> [Check] {
        let terms = signed.terms
        let authority = signed.authority
        let driver = signed.driver
        return [
            check("load and versions") {
                let v = versions()
                try require(v.interface == 1 && v.protocol == 2)
                return "interface \(v.interface), protocol \(v.protocol), library \(v.library)"
            },
            check("golden vector") {
                try require(try verifyGoldenVector() == golden.digest)
                try require(try validateAgreement(termsJson: golden.terms).digest == golden.digest)
                return String(golden.digest.prefix(12))
            },
            check("signed evidence") {
                let v = try verifyEvidence(
                    evidenceJson: signed.evidenceJson, trustedAuthority: authority, participant: driver)
                try require(v.role == .driver && v.agreement.digest == signed.digest)
                let status = try agreementStatus(
                    termsJson: terms, trustedAuthority: authority,
                    passengerConsent: signed.evidence.passenger,
                    driverConsent: signed.evidence.driver, seal: nil)
                try require(status.stage == .awaitingSeal)
                return "driver, awaiting seal without it"
            },
            refuses("altered bytes", .Malformed) {
                _ = try validateAgreement(termsJson: " " + terms)
            },
            refuses("newer protocol", .UnsupportedVersion) {
                let newer = terms.replacingOccurrences(of: "\"version\":2", with: "\"version\":3")
                _ = try validateAgreement(termsJson: newer)
            },
            refuses("wrong role", .InvalidSignature) {
                try verifyStatement(
                    termsJson: terms, statement: .consent(role: .passenger),
                    signature: signed.evidence.driver)
            },
            refuses("other authority", .UntrustedAuthority) {
                _ = try verifyEvidence(
                    evidenceJson: signed.evidenceJson, trustedAuthority: driver, participant: driver)
            },
            refuses("other participant", .NotParticipant) {
                _ = try verifyEvidence(
                    evidenceJson: signed.evidenceJson, trustedAuthority: authority,
                    participant: authority)
            },
            refuses("oversized input", .TooLarge) {
                _ = try validateAgreement(termsJson: String(repeating: "x", count: 17 * 1024))
            },
        ]
    }

    private static func require(_ condition: Bool) throws {
        if !condition { throw Failed() }
    }

    private static func check(_ name: String, _ body: () throws -> String) -> Check {
        do {
            return Check(name: name, passed: true, detail: try body())
        } catch {
            // Class only. A platform message could repeat an input.
            return Check(name: name, passed: false, detail: String(describing: type(of: error)))
        }
    }

    private static func refuses(
        _ name: String, _ expected: DiagnosticError, _ body: () throws -> Void
    ) -> Check {
        check("refuses " + name) {
            do {
                try body()
            } catch let error as DiagnosticError where error == expected {
                return "typed error"
            }
            throw Failed()
        }
    }
}
