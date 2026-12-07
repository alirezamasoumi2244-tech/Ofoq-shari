package com.ofoqshari.bz

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/** Periodically checks public GitHub releases and notifies only for versions newer than the installed app. */
class UpdateChecker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        return try {
            val installed = applicationContext.packageManager
                .getPackageInfo(applicationContext.packageName, 0).versionName ?: "0.0.0"
            val releases = JSONArray(fetchReleases())
            for (i in 0 until releases.length()) {
                val release = releases.optJSONObject(i) ?: continue
                if (release.optBoolean("draft", false) || release.optBoolean("prerelease", false)) continue
                val tag = release.optString("tag_name", "").trim()
                val remoteVersion = tag.removePrefix("v").removePrefix("V")
                if (remoteVersion.isBlank() || compareVersions(remoteVersion, installed) <= 0) continue
                val prefs = applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                if (prefs.getString(LAST_NOTIFIED, "") == tag) return Result.success()
                val page = release.optString("html_url", RELEASES_URL)
                val title = release.optString("name", "").ifBlank { "نسخه $remoteVersion" }
                val notes = release.optString("body", "").replace(Regex("\\s+"), " ").trim()
                val body = if (notes.isBlank()) "نسخه $remoteVersion افق شرعی منتشر شده است. برای دریافت، لمس کنید."
                    else "نسخه $remoteVersion منتشر شد: " + notes.take(180)
                postNotification(tag, title, body, page)
                prefs.edit().putString(LAST_NOTIFIED, tag).apply()
                return Result.success()
            }
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }

    private fun fetchReleases(): String {
        var connection: HttpURLConnection? = null
        try {
            connection = URL(API_URL).openConnection() as HttpURLConnection
            connection.connectTimeout = 15000
            connection.readTimeout = 15000
            connection.setRequestProperty("Accept", "application/vnd.github+json")
            connection.setRequestProperty("User-Agent", "OfoqShari-Android-UpdateChecker")
            connection.setRequestProperty("Cache-Control", "no-cache")
            if (connection.responseCode !in 200..299) throw IllegalStateException("GitHub HTTP ${connection.responseCode}")
            return connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            connection?.disconnect()
        }
    }

    private fun compareVersions(remote: String, installed: String): Int {
        fun parts(value: String) = value.substringBefore('-').split('.').map { it.toIntOrNull() ?: 0 }
        val a = parts(remote)
        val b = parts(installed)
        for (i in 0 until maxOf(a.size, b.size)) {
            val diff = (a.getOrElse(i) { 0 }).compareTo(b.getOrElse(i) { 0 })
            if (diff != 0) return diff
        }
        return 0
    }

    private fun postNotification(tag: String, title: String, body: String, page: String) {
        val manager = applicationContext.getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL, "به‌روزرسانی افق شرعی", NotificationManager.IMPORTANCE_DEFAULT).apply {
                    description = "اعلان انتشار نسخه‌های جدید افق شرعی"
                    setShowBadge(true)
                }
            )
        }
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(page)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val pending = PendingIntent.getActivity(
            applicationContext, tag.hashCode(), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(applicationContext, CHANNEL)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("آپدیت جدید افق شرعی")
            .setContentText(title)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(pending)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build()
        NotificationManagerCompat.from(applicationContext).notify(NOTIFICATION_ID, notification)
    }

    companion object {
        private const val PREFS = "ofoq_app_updates"
        private const val LAST_NOTIFIED = "last_notified_release"
        private const val CHANNEL = "ofoq_app_updates"
        private const val NOTIFICATION_ID = 18501
        private const val API_URL = "https://api.github.com/repos/alirezamasoumi2244-tech/Ofoq-shari/releases"
        private const val RELEASES_URL = "https://github.com/alirezamasoumi2244-tech/Ofoq-shari/releases"
        private const val PERIODIC_NAME = "ofoq_app_update_check_periodic"
        private const val INITIAL_NAME = "ofoq_app_update_check_initial"

        fun sync(context: Context) {
            val work = WorkManager.getInstance(context)
            val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
            val periodic = PeriodicWorkRequestBuilder<UpdateChecker>(12, TimeUnit.HOURS)
                .setConstraints(constraints)
                .build()
            work.enqueueUniquePeriodicWork(PERIODIC_NAME, ExistingPeriodicWorkPolicy.KEEP, periodic)
            val initial = OneTimeWorkRequestBuilder<UpdateChecker>().setConstraints(constraints).build()
            work.enqueueUniqueWork(INITIAL_NAME, ExistingWorkPolicy.KEEP, initial)
        }
    }
}
