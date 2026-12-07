package com.ofoqshari.bz

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.util.Log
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
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

/** Background checker for manually verified notices in the repository's official-source feed. */
class SchoolClosureWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val config = AzanCore.config(applicationContext)
        if (!config.optBoolean("schoolNotifEnabled", true)) return Result.success()
        val city = config.optString("city", "").trim()
        val province = config.optString("province", "").trim()
        if (city.isBlank()) return Result.success()

        return try {
            val raw = fetchFeed()

            val notices = JSONObject(raw).optJSONArray("notices") ?: return Result.success()
            val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("Asia/Tehran") }.format(Date())
            val prefs = AzanCore.prefs(applicationContext)
            val seen = (prefs.getStringSet(SEEN_KEY, emptySet()) ?: emptySet()).toMutableSet()
            val newlySeen = mutableSetOf<String>()

            for (i in 0 until notices.length()) {
                val n = notices.optJSONObject(i) ?: continue
                val id = n.optString("id", "").trim()
                val nCity = n.optString("city", "").trim()
                val nProvince = n.optString("province", "").trim()
                val start = parseDate(n.optString("date", "")) ?: continue
                val end = parseDate(n.optString("endAt", n.optString("date", ""))) ?: start
                val source = n.optString("sourceUrl", "")
                if (id.isBlank() || id in seen || n.optBoolean("verified", false).not()) continue
                if (n.optString("sourceName", "").isBlank() || !source.startsWith("https://")) continue
                if (normalize(nCity) != normalize(city) && nCity !in ALL_CITY_LABELS) continue
                if (nProvince.isNotBlank() && province.isNotBlank() &&
                    normalize(nProvince) != normalize(province) && nProvince !in ALL_PROVINCE_LABELS) continue
                if (end < today) continue
                val title = n.optString("title", "اطلاعیه مدارس")
                val mode = n.optString("mode", "وضعیت آموزشی")
                val body = buildString {
                    append("$city · $mode")
                    append("\n")
                    append(n.optString("reason", title))
                    append("\n")
                    append("تاریخ: ${n.optString("date", "")}")
                }
                try {
                    postNotification(id, title, body)
                    newlySeen.add(id)
                } catch (e: SecurityException) {
                    Log.w(TAG, "Notification permission is not granted", e)
                }
            }

            if (newlySeen.isNotEmpty()) {
                seen.addAll(newlySeen)
                prefs.edit().putStringSet(SEEN_KEY, seen.toList().takeLast(500).toSet()).apply()
            }
            prefs.edit().putLong("school_last_check", System.currentTimeMillis()).apply()
            Result.success()
        } catch (e: Exception) {
            Log.w(TAG, "School closure feed refresh failed", e)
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
                if (connection.responseCode !in 200..299) throw IllegalStateException("Feed HTTP ${connection.responseCode}")
                return connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            } catch (e: Exception) {
                lastError = e
            } finally {
                connection?.disconnect()
            }
        }
        throw lastError ?: IllegalStateException("No school feed endpoint available")
    }

    private fun postNotification(id: String, title: String, body: String) {
        if (Build.VERSION.SDK_INT >= 26) {
            val manager = applicationContext.getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(CHANNEL, "اطلاعیه تعطیلی مدارس", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "اطلاعیه‌های تأییدشده مدارس شهر انتخاب‌شده"
                setShowBadge(false)
            }
            manager.createNotificationChannel(channel)
        }
        val notification = NotificationCompat.Builder(applicationContext, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build()
        NotificationManagerCompat.from(applicationContext).notify(NOTIFICATION_BASE + (id.hashCode() and 0x3fff), notification)
    }

    private fun normalize(value: String): String = value.trim().replace("ي", "ی").replace("ك", "ک").replace(Regex("\\s+"), " ")

    private fun parseDate(value: String): String? = value.takeIf { it.matches(Regex("\\d{4}-\\d{2}-\\d{2}")) }

    companion object {
        private const val TAG = "OfoqSchoolWorker"
        private const val CHANNEL = "ofoq_school_closures"
        private const val NOTIFICATION_BASE = 45000
        private const val SEEN_KEY = "ofoq_school_seen_native_v1"
        private val ALL_CITY_LABELS = setOf("همه", "سراسری", "همه شهرها", "تمام شهرها", "کل استان", "استانی")
        private val ALL_PROVINCE_LABELS = setOf("همه", "سراسری", "همه استان‌ها", "کل کشور")
        // Prefer main after merge; fall back to the working feature branch during review.
        private val FEED_URLS = listOf(
            // Match the exact feed bundled in the 1.8.5 working branch while it is under review.
            "https://raw.githubusercontent.com/alirezamasoumi2244-tech/Ofoq-shari/fix/1.8.5-weather-school-integration/www/data/school-closures.json",
            // After merge, the main feed is the stable fallback.
            "https://raw.githubusercontent.com/alirezamasoumi2244-tech/Ofoq-shari/main/www/data/school-closures.json"
        )
        private const val PERIODIC_NAME = "ofoq_school_closures_periodic"
        private const val INITIAL_NAME = "ofoq_school_closures_initial"

        fun sync(context: Context, config: JSONObject) {
            val work = WorkManager.getInstance(context)
            if (!config.optBoolean("schoolNotifEnabled", true)) {
                work.cancelUniqueWork(PERIODIC_NAME)
                work.cancelUniqueWork(INITIAL_NAME)
                return
            }
            val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
            val periodic = PeriodicWorkRequestBuilder<SchoolClosureWorker>(20, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build()
            work.enqueueUniquePeriodicWork(PERIODIC_NAME, ExistingPeriodicWorkPolicy.KEEP, periodic)
            if (!AzanCore.prefs(context).contains("school_last_check")) {
                val initial = OneTimeWorkRequestBuilder<SchoolClosureWorker>().setConstraints(constraints).build()
                work.enqueueUniqueWork(INITIAL_NAME, ExistingWorkPolicy.KEEP, initial)
            }
        }
    }
}
