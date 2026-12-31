package org.huber.diagnostics

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import org.huber.mobile.Role
import org.huber.mobile.Statement
import org.huber.mobile.statementText
import org.huber.mobile.verifyStatement

/**
 * Asks this device what its Keystore can do. Each result is an observation, not a pass or fail.
 * Keys are throwaway, sign synthetic terms only and are deleted at once.
 */
object KeyProbe {
    private const val STORE = "AndroidKeyStore"
    private const val ALIAS = "huber-diagnostic-probe"
    private var step = ""

    fun run(terms: String, driver: String): Map<String, String> = buildMap {
        for (strongBox in listOf(false, true)) {
            val place = if (strongBox) "StrongBox" else "default"
            put("Ed25519 signing, $place", observe { ed25519(terms, driver, strongBox) })
            put("AES-256-GCM wrapping, $place", observe { aes(strongBox) })
        }
    }

    private fun observe(body: () -> String): String = try {
        step = "create"
        body()
    } catch (e: Exception) {
        // The step tells a missing feature apart from a fault in this probe.
        "failed to $step: ${e.javaClass.simpleName}"
    } finally {
        runCatching { KeyStore.getInstance(STORE).run { load(null); deleteEntry(ALIAS) } }
    }

    private fun ed25519(terms: String, driver: String, strongBox: Boolean): String {
        if (Build.VERSION.SDK_INT < 33) return "unavailable: needs Android 13"
        val spec = KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(ECGenParameterSpec("ed25519"))
            .setDigests(KeyProperties.DIGEST_NONE)
            .setIsStrongBoxBacked(strongBox)
            .build()
        val pair: KeyPair = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, STORE)
            .apply { initialize(spec) }.generateKeyPair()
        step = "inspect"
        // The key calls itself Ed25519, but Keystore only registers its factory under EC.
        val info = KeyFactory.getInstance(KeyProperties.KEY_ALGORITHM_EC, STORE)
            .getKeySpec(pair.private, KeyInfo::class.java)
        // The raw key is the last 32 bytes of its X.509 form. Huber's verifier must accept it.
        val raw = pair.public.encoded.takeLast(32).toByteArray().hex()
        val own = terms.replace(driver, raw)
        val consent = Statement.Consent(Role.DRIVER)
        step = "sign"
        val signature = Signature.getInstance("Ed25519").run {
            initSign(pair.private)
            update(statementText(own, consent).toByteArray())
            sign()
        }
        step = "verify"
        verifyStatement(own, consent, signature.hex())
        return "${level(info)}, signature accepted by Huber"
    }

    private fun aes(strongBox: Boolean): String {
        val purposes = KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        val spec = KeyGenParameterSpec.Builder(ALIAS, purposes)
            .setKeySize(256)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .apply {
                if (strongBox) {
                    if (Build.VERSION.SDK_INT < 28) return "unavailable: needs Android 9"
                    setIsStrongBoxBacked(true)
                }
            }
            .build()
        val key: SecretKey = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE)
            .apply { init(spec) }.generateKey()
        step = "inspect"
        val info = SecretKeyFactory.getInstance(key.algorithm, STORE)
            .getKeySpec(key, KeyInfo::class.java) as KeyInfo
        return level(info)
    }

    private fun level(info: KeyInfo): String {
        if (Build.VERSION.SDK_INT < 31) {
            @Suppress("DEPRECATION")
            return if (info.isInsideSecureHardware) "secure hardware" else "software"
        }
        return when (info.securityLevel) {
            KeyProperties.SECURITY_LEVEL_STRONGBOX -> "StrongBox"
            KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT -> "trusted environment"
            KeyProperties.SECURITY_LEVEL_SOFTWARE -> "software"
            else -> "unknown level"
        }
    }

    private fun ByteArray.hex() = joinToString("") { "%02x".format(it) }
}
