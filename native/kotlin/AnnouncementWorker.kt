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

/** Downloads active announcements from GitHub and displays each ID once per installation. */
class AnnouncementWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        return try {
            val root = JSONObject(fetchFeed())
            val items = root.optJSONArray("announcements") ?: org.json.JSONArray()
            val prefs = applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val seen = (prefs.getStringSet(SEEN_KEY, emptySet()) ?: emptySet()).toMutableSet()
            val delivered = mutableSetOf<String>()

            for (i in 0 until items.length()) {
                val item = items.optJSONObject(i) ?: continue
                val id = item.optString("id", "").trim()
                val message = item.optString("message", "")
                if (id.isBlank() || message.isBlank() || id in seen || !item.optBoolean("active", false)) continue
                if (item.optString("type") == "school_closure" || item.optString("category") == "school_closure") continue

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
            // School closures share the same background polling cycle as app announcements.
            // Failure of the optional school feed must not block ordinary announcements.
            processSchoolClosures()

            prefs.edit().putLong(LAST_CHECK_KEY, System.currentTimeMillis()).apply()
            scheduleNext(applicationContext)
            Result.success()
        } catch (e: Exception) {
            Log.w(TAG, "Announcement feed refresh failed", e)
            Result.retry()
        }
    }


    private fun processSchoolClosures() {
        try {
            val feeds = mutableListOf<org.json.JSONArray>()
            try {
                JSONObject(fetchUrl(SCHOOL_FEED_URL)).optJSONArray("notices")?.let { feeds.add(it) }
            } catch (e: Exception) { Log.w(TAG, "Dedicated school feed unavailable", e) }
            // Also accept structured school_closure records in the existing announcements feed.
            try {
                val announcements = JSONObject(fetchUrl(SCHOOL_ANNOUNCEMENTS_URL)).optJSONArray("announcements")
                if (announcements != null) {
                    val closures = org.json.JSONArray()
                    for (i in 0 until announcements.length()) {
                        val item = announcements.optJSONObject(i) ?: continue
                        if (item.optString("type") == "school_closure" || item.optString("category") == "school_closure") {
                            closures.put(item)
                        }
                    }
                    if (closures.length() > 0) feeds.add(closures)
                }
            } catch (e: Exception) { Log.w(TAG, "School announcements feed unavailable", e) }
            if (feeds.isEmpty()) return
            val location = applicationContext.getSharedPreferences(SCHOOL_PREFS, Context.MODE_PRIVATE)
            val province = location.getString("province", "").orEmpty().trim()
            val city = location.getString("city", "").orEmpty().trim()
            val grade = location.getString("grade", "همه مقاطع").orEmpty().trim()
            if (city.isBlank()) return

            val prefs = applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val seen = (prefs.getStringSet(SCHOOL_SEEN_KEY, emptySet()) ?: emptySet()).toMutableSet()
            val tehranTimeZone = java.util.TimeZone.getTimeZone("Asia/Tehran")
            val dateFormat = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).apply { timeZone = tehranTimeZone }
            val todayDate = java.util.Date()
            val today = dateFormat.format(todayDate)
            val tomorrowDate = java.util.Date(todayDate.time + TimeUnit.DAYS.toMillis(1))
            val tomorrow = dateFormat.format(tomorrowDate)
            val delivered = mutableSetOf<String>()

            for (items in feeds) {
                for (i in 0 until items.length()) {
                val item = items.optJSONObject(i) ?: continue
                val id = item.optString("id", "").trim()
                val itemProvince = item.optString("province", "").trim()
                val itemCity = item.optString("city", "").trim()
                val start = item.optString("date", "").trim()
                val end = item.optString("endAt", start).trim().ifBlank { start }
                val source = item.optString("sourceUrl", "").trim()
                val active = item.optBoolean("verified", false) &&
                    (!item.has("active") || item.optBoolean("active", false)) &&
                    id.isNotBlank() && province.isNotBlank() && itemProvince == province && (itemCity == "*" || itemCity == city) &&
                    start.matches(Regex("\\d{4}-\\d{2}-\\d{2}")) &&
                    end.matches(Regex("\\d{4}-\\d{2}-\\d{2}")) &&
                    tomorrow >= start && today <= end && source.startsWith("https://")
                if (!active) continue

                val grades = item.optJSONArray("grades")
                if (grade.isNotBlank() && grade != "همه مقاطع" && grades != null && grades.length() > 0) {
                    var gradeMatches = false
                    for (g in 0 until grades.length()) if (grades.optString(g) == grade || grades.optString(g) == "همه مقاطع") gradeMatches = true
                    if (!gradeMatches) continue
                }
                val deliveryKey = "school:$id:$today"
                if (deliveryKey in seen) continue

                val title = item.optString("title", "تعطیلی مدارس").ifBlank { "تعطیلی مدارس" }
                val mode = item.optString("mode", "تعطیل").ifBlank { "تعطیل" }
                val reason = item.optString("reason", "").trim()
                val body = buildString {
                    append(if (itemCity == "*") itemProvince else itemCity).append(" — ").append(mode)
                    if (reason.isNotBlank()) append("\n").append(reason)
                    append("\nتاریخ: ").append(start).append(if (start > today) " (فردا)" else "")
                }
                try {
                    postSchoolNotification(deliveryKey, title, body)
                    delivered.add(deliveryKey)
                } catch (e: SecurityException) {
                    Log.w(TAG, "School notification permission is not granted; will retry later", e)
                }
                }
            }

            if (delivered.isNotEmpty()) {
                seen.addAll(delivered)
                prefs.edit().putStringSet(SCHOOL_SEEN_KEY, seen.toList().takeLast(1000).toSet()).apply()
            }
        } catch (e: Exception) {
            Log.w(TAG, "School closure feed refresh failed", e)
        }
    }

    private fun fetchUrl(feedUrl: String): String {
        var connection: HttpURLConnection? = null
        try {
            connection = URL(feedUrl).openConnection() as HttpURLConnection
            connection.requestMethod = "GET"
            connection.connectTimeout = 12000
            connection.readTimeout = 12000
            connection.setRequestProperty("Accept", "application/json")
            connection.setRequestProperty("Cache-Control", "no-cache")
            if (connection.responseCode !in 200..299) {
                throw IllegalStateException("School closure feed HTTP ${connection.responseCode}")
            }
            return connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            connection?.disconnect()
        }
    }

    private fun postSchoolNotification(id: String, title: String, message: String) {
        if (Build.VERSION.SDK_INT >= 26) {
            val manager = applicationContext.getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(
                SCHOOL_CHANNEL, "تعطیلی مدارس", NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "اطلاعیه‌های تأییدشده تعطیلی مدارس شهر انتخاب‌شده"
                setShowBadge(true)
            }
            manager.createNotificationChannel(channel)
        }
        val notification = NotificationCompat.Builder(applicationContext, SCHOOL_CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(message)
            .setStyle(NotificationCompat.BigTextStyle().bigText(message))
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_EVENT)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        NotificationManagerCompat.from(applicationContext)
            .notify(NOTIFICATION_BASE + (id.hashCode() and 0x3fff), notification)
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
                if (connection.responseCode !in 200..299) {
                    throw IllegalStateException("Announcement feed HTTP ${connection.responseCode}")
                }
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
                CHANNEL, "اطلاعیه‌های افق شرعی", NotificationManager.IMPORTANCE_DEFAULT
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
        private const val SCHOOL_CHANNEL = "ofoq_school_closures"
        private const val SCHOOL_PREFS = "ofoq_school_location"
        private const val SCHOOL_SEEN_KEY = "school_delivered_ids_v1"
        private const val SCHOOL_FEED_URL = "https://raw.githubusercontent.com/alirezamasoumi2244-tech/Ofoq-shari/feature/1.8.5.2-from-1.8.5.1/www/data/school-closures.json"
        private const val SCHOOL_ANNOUNCEMENTS_URL = "https://raw.githubusercontent.com/alirezamasoumi2244-tech/Ofoq-shari/feature/1.8.5.2-from-1.8.5.1/www/data/announcements.json"
        private const val DEFAULT_TITLE = "اطلاعیه افق شرعی"
        private const val NOTIFICATION_BASE = 52000
        private const val CHAIN_NAME = "ofoq_announcements_minute_chain"
        private val FEED_URLS = listOf(
            "https://raw.githubusercontent.com/alirezamasoumi2244-tech/Ofoq-shari/feature/1.8.5.2-from-1.8.5.1/www/data/announcements.json",
            "https://raw.githubusercontent.com/alirezamasoumi2244-tech/Ofoq-shari/fix/1.8.5-offline-tehran-calendar/www/data/announcements.json"
        )

        private fun constraints() = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        private fun scheduleNext(context: Context) {
            val next = OneTimeWorkRequestBuilder<AnnouncementWorker>()
                .setInitialDelay(1, TimeUnit.HOURS)
                .setConstraints(constraints())
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                CHAIN_NAME, ExistingWorkPolicy.REPLACE, next
            )
        }

        fun scheduleBackgroundCheck(context: Context) {
            val next = OneTimeWorkRequestBuilder<AnnouncementWorker>()
                .setInitialDelay(1, TimeUnit.HOURS)
                .setConstraints(constraints())
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                CHAIN_NAME, ExistingWorkPolicy.REPLACE, next
            )
        }

        fun sync(context: Context) {
            val manager = WorkManager.getInstance(context)
            manager.cancelUniqueWork(CHAIN_NAME)
            val initial = OneTimeWorkRequestBuilder<AnnouncementWorker>()
                .setConstraints(constraints())
                .build()
            manager.enqueueUniqueWork(CHAIN_NAME, ExistingWorkPolicy.REPLACE, initial)
        }
    }
}
