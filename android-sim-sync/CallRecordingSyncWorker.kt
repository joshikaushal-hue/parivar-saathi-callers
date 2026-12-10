package com.parivarsaathi.simsync

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Environment
import android.telephony.TelephonyManager
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/**
 * Triggered automatically by Android whenever a SIM phone call ends (EXTRA_STATE_IDLE).
 * Schedules a background WorkManager job 6 seconds later to upload the newest call recording
 * to the Parivar Saathi Auto-Ingestion Server (auto-detects Hindi & Bengali).
 */
class CallEndReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != TelephonyManager.ACTION_PHONE_STATE_CHANGED) return
        val state = intent.getStringExtra(TelephonyManager.EXTRA_STATE)
        if (state == TelephonyManager.EXTRA_STATE_IDLE) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val request = OneTimeWorkRequestBuilder<CallRecordingSyncWorker>()
                .setInitialDelay(6, TimeUnit.SECONDS)
                .setConstraints(constraints)
                .build()

            WorkManager.getInstance(context).enqueue(request)
        }
    }
}

/**
 * Scans standard Android built-in call recording directories and uploads any new audio files
 * directly to POST /api/sim-upload with automatic deduplication.
 */
class CallRecordingSyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    private val prefs = appContext.getSharedPreferences("parivar_saathi_sync", Context.MODE_PRIVATE)

    override suspend fun doWork(): Result {
        val serverUrl = prefs.getString("server_url", "")?.trimEnd('/') ?: return Result.success()
        if (serverUrl.isEmpty()) return Result.success()

        val apiSecret = prefs.getString("api_secret", "parivar-saathi-secret") ?: ""
        val agentName = prefs.getString("agent_name", "Parivar Saathi Counsellor") ?: "Counsellor"
        val uploaded = prefs.getStringSet("uploaded_paths", emptySet())?.toMutableSet() ?: mutableSetOf()

        val root = Environment.getExternalStorageDirectory()
        val candidateDirs = listOf(
            File(root, "Recordings/Call"),
            File(root, "MIUI/sound_recorder/call_rec"),
            File(root, "Music/Recordings/Call Recordings"),
            File(root, "Record/Call"),
            File(root, "Sounds/CallRecord"),
            File(root, "Call")
        )

        val cutoffMs = System.currentTimeMillis() - TimeUnit.HOURS.toMillis(2)
        val audioExts = setOf("m4a", "mp3", "wav", "amr", "aac", "ogg")

        var allOk = true
        for (dir in candidateDirs) {
            if (!dir.exists() || !dir.isDirectory) continue
            dir.listFiles()?.forEach { file ->
                if (!file.isFile) return@forEach
                if (file.extension.lowercase() !in audioExts) return@forEach
                if (file.lastModified() < cutoffMs) return@forEach
                if (file.absolutePath in uploaded) return@forEach

                val ok = uploadRecording(serverUrl, apiSecret, agentName, file)
                if (ok) {
                    uploaded.add(file.absolutePath)
                } else {
                    allOk = false
                }
            }
        }

        prefs.edit().putStringSet("uploaded_paths", uploaded).apply()
        return if (allOk) Result.success() else Result.retry()
    }

    private fun uploadRecording(
        serverUrl: String,
        apiSecret: String,
        agentName: String,
        file: File
    ): Boolean {
        return try {
            val conn = URL("$serverUrl/api/sim-upload").openConnection() as HttpURLConnection
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.connectTimeout = 15_000
            conn.readTimeout = 90_000
            conn.setRequestProperty("Content-Type", "audio/mp4")
            conn.setRequestProperty("X-Api-Secret", apiSecret)
            conn.setRequestProperty("X-Agent-Name", agentName)
            conn.setRequestProperty("X-File-Name", file.name)

            file.inputStream().use { input ->
                conn.outputStream.use { output -> input.copyTo(output) }
            }

            val code = conn.responseCode
            conn.disconnect()
            code in 200..299
        } catch (_: Exception) {
            false
        }
    }
}
