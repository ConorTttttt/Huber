package org.huber.diagnostics

import org.huber.mobile.DiagnosticException
import org.huber.mobile.Role
import org.huber.mobile.Stage
import org.huber.mobile.Statement
import org.huber.mobile.agreementStatus
import org.huber.mobile.validateAgreement
import org.huber.mobile.verifyEvidence
import org.huber.mobile.verifyGoldenVector
import org.huber.mobile.verifyStatement
import org.huber.mobile.versions
import org.json.JSONObject

class Check(val name: String, val passed: Boolean, val detail: String)

/** Checks that need only the Rust library, so the desktop test and the phone run the same code. */
object Diagnostics {
    private const val INTERFACE = 1u
    private const val PROTOCOL: UByte = 2u

    fun run(golden: JSONObject, signed: JSONObject): List<Check> {
        val terms = signed.getString("terms")
        val authority = signed.getString("authority")
        val driver = signed.getString("driver")
        val evidence = signed.getString("evidence_json")
        val parts = signed.getJSONObject("evidence")
        return listOf(
            check("load and versions") {
                val v = versions()
                require(v.`interface` == INTERFACE && v.protocol == PROTOCOL)
                "interface ${v.`interface`}, protocol ${v.protocol}, library ${v.library}"
            },
            check("golden vector") {
                val expected = golden.getString("digest")
                require(verifyGoldenVector() == expected)
                require(validateAgreement(golden.getString("terms")).digest == expected)
                expected.take(12)
            },
            check("signed evidence") {
                val v = verifyEvidence(evidence, authority, driver)
                require(v.role == Role.DRIVER && v.agreement.digest == signed.getString("digest"))
                val status = agreementStatus(
                    terms, authority, parts.getString("passenger"), parts.getString("driver"), null,
                )
                require(status.stage == Stage.AWAITING_SEAL)
                "driver, awaiting seal without it"
            },
            refused<DiagnosticException.Malformed>("altered bytes") { validateAgreement(" $terms") },
            refused<DiagnosticException.UnsupportedVersion>("newer protocol") {
                validateAgreement(terms.replace("\"version\":2", "\"version\":3"))
            },
            refused<DiagnosticException.InvalidSignature>("wrong role") {
                verifyStatement(terms, Statement.Consent(Role.PASSENGER), parts.getString("driver"))
            },
            refused<DiagnosticException.UntrustedAuthority>("other authority") {
                verifyEvidence(evidence, driver, driver)
            },
            refused<DiagnosticException.NotParticipant>("other participant") {
                verifyEvidence(evidence, authority, authority)
            },
            refused<DiagnosticException.TooLarge>("oversized input") {
                validateAgreement("x".repeat(17 * 1024))
            },
        )
    }

    fun check(name: String, body: () -> String): Check = try {
        Check(name, true, body())
    } catch (e: Throwable) {
        // Class only. A platform message could repeat an input.
        Check(name, false, e.javaClass.simpleName)
    }

    private inline fun <reified E : DiagnosticException> refused(
        name: String,
        crossinline body: () -> Unit,
    ) = check("refuses $name") {
        val error = try {
            body()
            null
        } catch (e: DiagnosticException) {
            e
        }
        require(error is E)
        "typed error"
    }
}
