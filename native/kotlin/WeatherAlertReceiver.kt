package com.ofoqshari.bz

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

object WeatherAlerts {
    private const val ACTION = "com.ofoqshari.bz.WEATHER_CHECK"
    private const val STATUS_CHANNEL = "ofoq_weather_status"
    private const val ALERT_CHANNEL = "ofoq_weather_alerts"
    private const val INTERVAL = 20L * 60L * 1000L
    private const val STATUS_ID = 5203
    private const val ALERT_ID = 5204

    fun schedule(c: Context) {
        val prefs = c.getSharedPreferences("ofoq_weather", Context.MODE_PRIVATE)
        if (!prefs.getBoolean("alerts_enabled", true)) return
        val pi = PendingIntent.getBroadcast(
            c, 5201, Intent(c, WeatherAlertReceiver::class.java).setAction(ACTION),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        c.getSystemService(AlarmManager::class.java)
            .setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + INTERVAL, pi)
    }

    fun cancel(c: Context) {
        val pi = PendingIntent.getBroadcast(
            c, 5201, Intent(c, WeatherAlertReceiver::class.java).setAction(ACTION),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        c.getSystemService(AlarmManager::class.java).cancel(pi)
        NotificationManagerCompat.from(c).cancel(STATUS_ID)
        NotificationManagerCompat.from(c).cancel(ALERT_ID)
    }

    fun check(c: Context, done: () -> Unit) {
        val prefs = c.getSharedPreferences("ofoq_weather", Context.MODE_PRIVATE)
        if (!prefs.getBoolean("alerts_enabled", true)) {
            done()
            return
        }
        val lat = prefs.getString("lat", null)?.toDoubleOrNull()
        val lon = prefs.getString("lon", null)?.toDoubleOrNull()
        if (lat == null || lon == null) {
            schedule(c)
            done()
            return
        }

        Thread {
            var connection: HttpURLConnection? = null
            try {
                val url = URL(
                    "https://api.open-meteo.com/v1/forecast?latitude=$lat&longitude=$lon" +
                        "&current=temperature_2m,weather_code" +
                        "&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto"
                )
                connection = (url.openConnection() as HttpURLConnection).apply {
                    connectTimeout = 10000
                    readTimeout = 10000
                }
                val body = connection.inputStream.bufferedReader().use { it.readText() }
                val root = JSONObject(body)
                val current = root.getJSONObject("current")
                val daily = root.getJSONObject("daily")
                val temperature = current.getDouble("temperature_2m")
                val code = current.getInt("weather_code")
                val minimum = daily.getJSONArray("temperature_2m_min").getDouble(0)
                val maximum = daily.getJSONArray("temperature_2m_max").getDouble(0)
                val oldTemperature = prefs.getFloat("last_temp", Float.NaN).toDouble()
                val oldCode = prefs.getInt("last_code", -1)
                val now = System.currentTimeMillis()
                val rainStarted = code in 51..99 && oldCode !in 51..99
                val temperatureChanged = !oldTemperature.isNaN() &&
                    kotlin.math.abs(temperature - oldTemperature) >= 6.0
                val alertCooldownPassed =
                    now - prefs.getLong("last_alert", 0L) >= 6L * 60L * 60L * 1000L

                prefs.edit()
                    .putFloat("last_temp", temperature.toFloat())
                    .putInt("last_code", code)
                    .putString("temperature", String.format(Locale.US, "%.0f", temperature))
                    .putString("min_temp", String.format(Locale.US, "%.0f", minimum))
                    .putString("max_temp", String.format(Locale.US, "%.0f", maximum))
                    .putString("description", description(code))
                    .putString("updated", "به‌روزرسانی خودکار")
                    .apply()

                val city = prefs.getString("city", "شهر انتخاب‌شده") ?: "شهر انتخاب‌شده"
                notifyStatus(c, city, temperature, description(code), minimum, maximum)
                if ((rainStarted || temperatureChanged) && alertCooldownPassed) {
                    val message = if (rainStarted) {
                        "وضعیت بارش در منطقه شما تغییر کرده است."
                    } else {
                        "دمای هوا نسبت به بررسی قبلی تغییر محسوسی داشته است."
                    }
                    notifyAlert(c, city, message, temperature)
                    prefs.edit().putLong("last_alert", now).apply()
                }
                WeatherWidget.refreshAll(c)
            } catch (_: Exception) {
                // Keep the last successful notification and retry at the next scheduled check.
            } finally {
                connection?.disconnect()
                schedule(c)
                done()
            }
        }.start()
    }

    private fun description(code: Int): String = when (code) {
        0 -> "آسمان صاف"
        1, 2, 3 -> "کمی تا نیمه‌ابری"
        45, 48 -> "مه‌آلود"
        in 51..67, in 80..82 -> "بارانی"
        in 71..77, in 85..86 -> "برفی"
        in 95..99 -> "رعدوبرق"
        else -> "وضعیت هوا"
    }

    private fun launchIntent(c: Context): PendingIntent? {
        val launch = c.packageManager.getLaunchIntentForPackage(c.packageName) ?: return null
        return PendingIntent.getActivity(
            c, 5202, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
    }

    private fun notifyStatus(
        c: Context, city: String, temperature: Double, description: String,
        minimum: Double, maximum: Double
    ) {
        if (Build.VERSION.SDK_INT >= 26) {
            c.getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(
                    STATUS_CHANNEL, "وضعیت آب‌وهوا", NotificationManager.IMPORTANCE_LOW
                )
            )
        }
        val details = "$city\nدمای فعلی: ${temperature.toInt()}° · $description\n" +
            "کمینه: ${minimum.toInt()}° · بیشینه: ${maximum.toInt()}°"
        val notification = NotificationCompat.Builder(c, STATUS_CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_compass)
            .setContentTitle("افق شرعی · آب‌وهوا")
            .setContentText("${temperature.toInt()}° · $description · ${minimum.toInt()}° / ${maximum.toInt()}°")
            .setStyle(NotificationCompat.BigTextStyle().bigText(details))
            .setContentIntent(launchIntent(c))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
        try {
            NotificationManagerCompat.from(c).notify(STATUS_ID, notification)
        } catch (_: SecurityException) {
        }
    }

    private fun notifyAlert(c: Context, city: String, message: String, temperature: Double) {
        if (Build.VERSION.SDK_INT >= 26) {
            c.getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(
                    ALERT_CHANNEL, "هشدارهای آب‌وهوا", NotificationManager.IMPORTANCE_DEFAULT
                )
            )
        }
        val notification = NotificationCompat.Builder(c, ALERT_CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_compass)
            .setContentTitle("هشدار آب‌وهوا · $city")
            .setContentText(message)
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .bigText("$message\nدمای فعلی: ${temperature.toInt()}°")
            )
            .setContentIntent(launchIntent(c))
            .setAutoCancel(true)
            .setOnlyAlertOnce(false)
            .build()
        try {
            NotificationManagerCompat.from(c).notify(ALERT_ID, notification)
        } catch (_: SecurityException) {
        }
    }
}

class WeatherAlertReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, intent: Intent) {
        if (intent.action == "com.ofoqshari.bz.WEATHER_CHECK") {
            val pending = goAsync()
            WeatherAlerts.check(c) { pending.finish() }
        }
    }
}
