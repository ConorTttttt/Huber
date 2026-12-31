package org.huber.diagnostics

import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.os.Debug
import android.os.SystemClock
import android.util.Log
import android.widget.ScrollView
import android.widget.TextView
import kotlin.concurrent.thread
import org.json.JSONObject

/** Runs every check once and shows the report. Reads and stores nothing about the user. */
class MainActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val text = TextView(this).apply {
            setPadding(32, 32, 32, 32)
            setTextIsSelectable(true)
            text = "Running"
        }
        setContentView(ScrollView(this).apply {
            fitsSystemWindows = true
            addView(text)
        })
        thread {
            val report = report()
            // scripts/run-android.sh reads this tag.
            report.lines().forEach { Log.i("HuberDiag", it) }
            runOnUiThread { text.text = report }
        }
    }

    private fun asset(name: String) =
        JSONObject(assets.open(name).bufferedReader().use { it.readText() })

    private fun report(): String {
        val golden = asset("golden-v2.json")
        val signed = asset("signed-v2.json")
        val start = SystemClock.elapsedRealtime()
        val checks = Diagnostics.run(golden, signed)
        val elapsed = SystemClock.elapsedRealtime() - start
        val keys = Diagnostics.check("key probe") {
            KeyProbe.run(signed.getString("terms"), signed.getString("driver"))
                .entries.joinToString("\n") { "INFO ${it.key}: ${it.value}" }
        }
        val passed = checks.all { it.passed } && keys.passed
        return buildString {
            appendLine("INFO ${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT}), ${Build.SUPPORTED_ABIS.first()}")
            appendLine("INFO build ${if (BuildConfig.DEBUG) "debug" else "release"}, library load and checks $elapsed ms, PSS ${Debug.getPss() / 1024} MB")
            checks.forEach { appendLine("${if (it.passed) "PASS" else "FAIL"} ${it.name}: ${it.detail}") }
            appendLine(keys.detail)
            append("RESULT ${if (passed) "PASS" else "FAIL"}")
        }
    }
}
