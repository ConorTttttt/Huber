package org.huber.diagnostics

import java.io.File
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

/** Kotlin bindings on the build machine. This is not evidence about Android or a phone. */
class DesktopTest {
    @Test
    fun everyCheckPasses() {
        fun fixture(name: String) =
            JSONObject(File(System.getProperty("fixtures"), name).readText())
        val checks = Diagnostics.run(fixture("golden-v2.json"), fixture("signed-v2.json"))
        assertEquals(emptyList<String>(), checks.filter { !it.passed }.map { "${it.name}: ${it.detail}" })
        assertEquals(9, checks.size)
    }
}
