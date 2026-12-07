package com.ofoqshari.bz

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/**
 * Delivers manually authored announcements from www/data/announcements.json.
 * Each announcement ID is delivered at most once per installation.
 */
class AnnouncementWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        return try {
            val root = JSONObject(fetchFeed())
            val items = root.optJSONArray("announcements") ?: run { scheduleNext(applicationContext); return Result.success() }
            val prefs = applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val seen = (prefs.getStringSet(SEEN_KEY, emptySet()) ?: emptySet()).toMutableSet()
            val delivered = mutableSetOf<String>()

            for (i in 0 until items.length()) {
                val item = items.optJSONObject(i) ?: continue
                val id = item.optString("id", "").trim()
                val message = item.optString("message", "")
                if (id.isBlank() || message.isBlank() || id in seen || !item.optBoolean("active", false)) continue

                val title = item.optString("title", "").trim().ifBlank { DEFAULT_TITLE }
                try {
                    postNotification(id, title, message)
                    delivered.add(id)
                } catch (e: SecurityException) {
                    Log.w(TAG, "Notification permission is not granted; will retry later", e)
                }
            }

            if (delivered.isNotEmpty()) {
                seen.addAll(delivered)
                prefs.edit().putStringSet(SEEN_KEY, seen.toList().takeLast(1000).toSet()).apply()
            }
            prefs.edit().putLong(LAST_CHECK_KEY, System.currentTimeMillis()).apply()
            scheduleNext(applicationContext)
            Result.success()
        } catch (e: Exception) {
            Log.w(TAG, "Announcement feed refresh failed", e)
            Result.retry()
        }
    }

    private fun fetchFeed(): String {
        var lastError: Exception? = null
        for (feedUrl in FEED_URLS) {
            var connection: HttpURLConnection? = null
            try {
                connection = URL(feedUrl).openConnection() as HttpURLConnection
                connection.requestMethod = "GET"
                connection.connectTimeout = 12000
                connection.readTimeout = 12000
                connection.setRequestProperty("Accept", "application/json")
                connection.setRequestProperty("Cache-Control", "no-cache")
                if (connection.responseCode !in 200..299) throw IllegalStateException("Announcement feed HTTP ${connection.responseCode}")
                return connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            } catch (e: Exception) {
                lastError = e
            } finally {
                connection?.disconnect()
            }
        }
        throw lastError ?: IllegalStateException("No announcement feed endpoint available")
    }
    private fun postNotification(id: String, title: String, message: String) {
        if (Build.VERSION.SDK_INT >= 26) {
            val manager = applicationContext.getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(
                CHANNEL,
                "اطلاعیه‌های افق شرعی",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "اطلاعیه‌های رسمی منتشرشده از طرف افق شرعی"
                setShowBadge(true)
            }
            manager.createNotificationChannel(channel)
        }

        val notification = NotificationCompat.Builder(applicationContext, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(message)
            .setStyle(NotificationCompat.BigTextStyle().bigText(message))
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build()

        NotificationManagerCompat.from(applicationContext)
            .notify(NOTIFICATION_BASE + (id.hashCode() and 0x3fff), notification)
    }

    companion object {
        private const val TAG = "OfoqAnnouncements"
        private const val PREFS = "ofoq_announcements"
        private const val SEEN_KEY = "delivered_ids_v1"
        private const val LAST_CHECK_KEY = "last_check"
        private const val CHANNEL = "ofoq_announcements"
        private const val DEFAULT_TITLE = "اطلاعیه افق شرعی"
        private const val NOTIFICATION_BASE = 52000
        private const val CHAIN_NAME = "ofoq_announcements_minute_chain"
        private const val INITIAL_NAME = "ofoq_announcements_initial"
        private val FEED_URLS = listOf("https://raw.githubusercontent.com/alirezamasoumi2244-tech/Ofoq-shari/main/www/data/announcements.json", "https://raw.githubusercontent.com/alirezamasoumi2244-tech/Ofoq-shari/fix/1.8.5-weather-school-integration/www/data/announcements.json")

        private fun constraints() = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        private fun scheduleNext(context: Context) {
            val next = OneTimeWorkRequestBuilder<AnnouncementWorker>()
                .setInitialDelay(1, TimeUnit.HOURS)
                .setConstraints(constraints())
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                CHAIN_NAME,
                ExistingWorkPolicy.REPLACE,
                next
            )
        }

        fun scheduleBackgroundCheck(context: Context) {\n            val next = OneTimeWorkRequestBuilder<AnnouncementWorker>()\n                .setInitialDelay(1, TimeUnit.HOURS)\n                .setConstraints(constraints())\n                .build()\n            WorkManager.getInstance(context).enqueueUniqueWork(\n                CHAIN_NAME, ExistingWorkPolicy.REPLACE, next\n            )\n        }\n\n        fun sync(context: Context) {
            val manager = WorkManager.getInstance(context)
            manager.cancelUniqueWork("ofoq_announcements_periodic")
            val initial = OneTimeWorkRequestBuilder<AnnouncementWorker>()
                .setConstraints(constraints())
                .build()
            manager.cancelUniqueWork(CHAIN_NAME)
            manager.enqueueUniqueWork(CHAIN_NAME, ExistingWorkPolicy.REPLACE, initial)
        }
    }
}
