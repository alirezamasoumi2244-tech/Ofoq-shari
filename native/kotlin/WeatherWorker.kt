package com.ofoqshari.bz

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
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
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

/**
 * Background weather notification.
 *
 * WorkManager's 20-minute period is a target, not an exact alarm: Android may
 * defer it to protect battery life. The worker reads the latest city/coordinates
 * from AzanCore config on every run, so city changes do not require rescheduling.
 */
class WeatherWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val cfg = AzanCore.config(applicationContext)
        if (!cfg.optBoolean("weatherEnabled", true)) {
            cancelWeatherNotification()
            return Result.success()
        }

        val lat = cfg.optDouble("lat", Double.NaN)
        val lon = cfg.optDouble("lng", Double.NaN)
        if (!lat.isFinite() || !lon.isFinite() || lat !in -90.0..90.0 || lon !in -180.0..180.0) {
            return Result.success()
        }

        return try {
            val city = cfg.optString("city", "شهر انتخاب‌شده").ifBlank { "شهر انتخاب‌شده" }
            val url = URL(
                "https://api.open-meteo.com/v1/forecast" +
                    "?latitude=$lat&longitude=$lon" +
                    "&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m" +
                    "&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto"
            )
            val connection = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 10000
                readTimeout = 10000
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "OfoqShari-Weather/1.0")
            }
            val payload = try {
                if (connection.responseCode !in 200..299) throw IllegalStateException("Weather HTTP ${connection.responseCode}")
                connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            } finally {
                connection.disconnect()
            }

            val root = JSONObject(payload)
            val current = root.getJSONObject("current")
            val daily = root.getJSONObject("daily")
            val temp = current.getDouble("temperature_2m").roundToInt()
            val feels = current.optDouble("apparent_temperature", temp.toDouble()).roundToInt()
            val humidity = current.optInt("relative_humidity_2m", -1)
            val wind = current.optDouble("wind_speed_10m", -1.0).roundToInt()
            val code = current.optInt("weather_code", -1)
            val max = daily.getJSONArray("temperature_2m_max").optDouble(0, temp.toDouble()).roundToInt()
            val min = daily.getJSONArray("temperature_2m_min").optDouble(0, temp.toDouble()).roundToInt()
            val isDay = current.optInt("is_day", 1) == 1
            val condition = condition(code, isDay)
            showWeather(city, temp, condition, min, max, feels, humidity, wind)

            AzanCore.prefs(applicationContext).edit()
                .putLong("weather_last_success", System.currentTimeMillis())
                .putString("weather_last_city", city)
                .putFloat("weather_last_lat", lat.toFloat())
                .putFloat("weather_last_lng", lon.toFloat())
                .apply()
            Result.success()
        } catch (e: Exception) {
            android.util.Log.w("OfoqWeather", "Weather refresh failed; WorkManager will retry", e)
            Result.retry()
        }
    }

    private fun showWeather(
        city: String, temp: Int, condition: String, min: Int, max: Int,
        feels: Int, humidity: Int, wind: Int
    ) {
        if (Build.VERSION.SDK_INT >= 26) {
            val manager = applicationContext.getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(CHANNEL, "آب‌وهوای افق شرعی", NotificationManager.IMPORTANCE_LOW).apply {
                description = "نمایش آرام و به‌روز وضعیت آب‌وهوا"
                setShowBadge(false)
                setSound(null, null)
                enableVibration(false)
                lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
            }
            manager.createNotificationChannel(channel)
        }

        val details = buildString {
            append("$condition  •  کمینه ${fa(min)}°  /  بیشینه ${fa(max)}°")
            append("\nحس‌شده: ${fa(feels)}°")
            if (humidity >= 0) append("  •  رطوبت: ${fa(humidity)}٪")
            if (wind >= 0) append("\nسرعت باد: ${fa(wind)} کیلومتر بر ساعت")
        }
        val notification = NotificationCompat.Builder(applicationContext, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_compass)
            .setContentTitle("$city  •  ${fa(temp)}°")
            .setContentText("$condition  |  ${fa(min)}° تا ${fa(max)}°")
            .setSubText("افق شرعی · آب‌وهوا")
            .setStyle(NotificationCompat.BigTextStyle().bigText(details))
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setVisibility(androidx.core.app.NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setShowWhen(true)
            .setWhen(System.currentTimeMillis())
            .build()
        try {
            NotificationManagerCompat.from(applicationContext).notify(NOTIFICATION_ID, notification)
        } catch (e: SecurityException) {
            android.util.Log.w("OfoqWeather", "Notification permission is not granted", e)
        }
    }

    private fun cancelWeatherNotification() {
        try { NotificationManagerCompat.from(applicationContext).cancel(NOTIFICATION_ID) } catch (_: Exception) {}
    }

    private fun condition(code: Int, isDay: Boolean): String = when (code) {
        0 -> if (isDay) "آسمان صاف و آفتابی" else "آسمان صاف"
        1 -> "عمدتاً صاف"
        2 -> "نیمه‌ابری"
        3 -> "ابری"
        45, 48 -> "مه‌آلود"
        51, 53, 55 -> "نم‌نم باران"
        56, 57 -> "باران یخ‌زن"
        61 -> "باران خفیف"
        63 -> "باران"
        65 -> "باران شدید"
        66, 67 -> "باران یخ‌زن"
        71 -> "برف خفیف"
        73 -> "برف"
        75, 77 -> "بارش برف"
        80 -> "رگبار خفیف"
        81 -> "رگبار"
        82 -> "رگبار شدید"
        85, 86 -> "رگبار برف"
        95, 96, 99 -> "رعدوبرق"
        else -> "وضعیت هوا"
    }

    private fun fa(value: Int): String = value.toString().map { ch ->
        if (ch in '0'..'9') ('۰'.code + (ch.code - '0'.code)).toChar() else ch
    }.joinToString("")

    companion object {
        private const val CHANNEL = "ofoq_weather_status"
        private const val NOTIFICATION_ID = 3205
        private const val PERIODIC_NAME = "ofoq_weather_periodic"
        private const val INITIAL_NAME = "ofoq_weather_initial"

        fun sync(context: Context, config: JSONObject) {
            val work = WorkManager.getInstance(context)
            val enabled = config.optBoolean("weatherEnabled", true)
            val lat = config.optDouble("lat", Double.NaN)
            val lon = config.optDouble("lng", Double.NaN)
            if (!enabled || !lat.isFinite() || !lon.isFinite()) {
                work.cancelUniqueWork(PERIODIC_NAME)
                work.cancelUniqueWork(INITIAL_NAME)
                try { NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID) } catch (_: Exception) {}
                return
            }

            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val periodic = PeriodicWorkRequestBuilder<WeatherWorker>(20, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build()
            work.enqueueUniquePeriodicWork(PERIODIC_NAME, ExistingPeriodicWorkPolicy.KEEP, periodic)

            val prefs = AzanCore.prefs(context)
            val city = config.optString("city", "")
            val oldCity = prefs.getString("weather_last_city", "")
            val oldLat = prefs.getFloat("weather_last_lat", Float.NaN)
            val oldLon = prefs.getFloat("weather_last_lng", Float.NaN)
            val locationChanged = oldCity != city ||
                !oldLat.isFinite() || !oldLon.isFinite() ||
                kotlin.math.abs(oldLat - lat.toFloat()) > 0.01f ||
                kotlin.math.abs(oldLon - lon.toFloat()) > 0.01f
            if (locationChanged || !prefs.contains("weather_last_success")) {
                val first = OneTimeWorkRequestBuilder<WeatherWorker>()
                    .setConstraints(constraints)
                    .build()
                work.enqueueUniqueWork(INITIAL_NAME, ExistingWorkPolicy.REPLACE, first)
            }
        }
    }
}
