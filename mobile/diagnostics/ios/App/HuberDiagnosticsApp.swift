import SwiftUI
import UIKit

/// Runs every check once and shows the report. Reads and stores nothing about the user.
@main
struct HuberDiagnosticsApp: App {
    @State private var report = "Running"

    var body: some Scene {
        WindowGroup {
            ScrollView {
                Text(report)
                    .font(.footnote.monospaced())
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding()
            }
            .task {
                let device = UIDevice.current
                let system = "\(device.model), \(device.systemName) \(device.systemVersion)"
                let text = await Task.detached { makeReport(system: system) }.value
                report = text
                // scripts/run-ios-simulator.sh reads this from standard output.
                print(text)
                fflush(stdout)
            }
        }
    }
}

private func makeReport(system: String) -> String {
    let start = ContinuousClock.now
    let fixtures: (Golden, Signed)
    do {
        fixtures = (try load("golden-v2"), try load("signed-v2"))
    } catch {
        return "RESULT FAIL fixtures missing"
    }
    let checks = Diagnostics.run(golden: fixtures.0, signed: fixtures.1)
    let elapsed = start.duration(to: .now)
    #if DEBUG
    let build = "debug"
    #else
    let build = "release"
    #endif
    #if targetEnvironment(simulator)
    let place = "SIMULATOR, not a phone"
    #else
    let place = hardwareModel()
    #endif
    var lines = ["INFO \(system), \(place)", "INFO build \(build), fixtures and checks \(elapsed)"]
    lines += checks.map { "\($0.passed ? "PASS" : "FAIL") \($0.name): \($0.detail)" }
    lines += KeyProbe.run(signed: fixtures.1).map { "INFO \($0)" }
    lines.append("RESULT \(checks.allSatisfy(\.passed) ? "PASS" : "FAIL")")
    return lines.joined(separator: "\n")
}

private func load<T: Decodable>(_ name: String) throws -> T {
    guard let url = Bundle.main.url(forResource: name, withExtension: "json") else {
        throw CocoaError(.fileNoSuchFile)
    }
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    return try decoder.decode(T.self, from: Data(contentsOf: url))
}

/// Model code such as "iPhone17,3". Not a device identifier.
private func hardwareModel() -> String {
    var info = utsname()
    uname(&info)
    return withUnsafeBytes(of: &info.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
}
