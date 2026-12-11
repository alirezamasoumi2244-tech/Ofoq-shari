package com.ofoqshari.bz

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONArray
import org.json.JSONObject

/** Exact, one-shot personal reminders. AlarmClock alarms survive Doze and need no exact-alarm special access. */
object ReminderScheduler {
    private const val PREFS = "ofoq_personal_reminders"
    private const val KEY = "items"
    private const val CH_SILENT = "ofoq_reminder_silent"
    private const val CH_SOUND = "ofoq_reminder_sound"
    private const val CH_BOTH = "ofoq_reminder_both"

    private fun items(c: Context): JSONArray = try {
        JSONArray(c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]") ?: "[]")
    } catch (_: Exception) { JSONArray() }

    private fun save(c: Context, a: JSONArray) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, a.toString()).apply()
    }

    private fun requestCode(id: String) = (id.hashCode() and 0x7fffffff).coerceAtLeast(1)

    private fun pending(c: Context, id: String): PendingIntent {
        val intent = Intent(c, ReminderReceiver::class.java)
            .setAction("com.ofoqshari.bz.REMINDER.$id")
            .putExtra("id", id)
        return PendingIntent.getBroadcast(c, requestCode(id), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    fun schedule(c: Context, item: JSONObject) {
        val id = item.getString("id")
        val at = item.getLong("timestamp")
        val a = items(c)
        val next = JSONArray()
        for (i in 0 until a.length()) {
            val old = a.optJSONObject(i) ?: continue
            if (old.optString("id") != id) next.put(old)
        }
        next.put(item)
        save(c, next)
        arm(c, item)
    }

    private fun arm(c: Context, item: JSONObject) {
        val at = item.optLong("timestamp", 0L)
        if (at <= System.currentTimeMillis()) return
        val id = item.optString("id")
        val am = c.getSystemService(AlarmManager::class.java)
        val show = c.packageManager.getLaunchIntentForPackage(c.packageName)?.let {
            PendingIntent.getActivity(c, requestCode(id) + 500000, it,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
        am.setAlarmClock(AlarmManager.AlarmClockInfo(at, show), pending(c, id))
    }

    fun cancel(c: Context, id: String) {
        try { c.getSystemService(AlarmManager::class.java).cancel(pending(c, id)) } catch (_: Exception) {}
        val a = items(c)
        val next = JSONArray()
        for (i in 0 until a.length()) {
            val old = a.optJSONObject(i) ?: continue
            if (old.optString("id") != id) next.put(old)
        }
        save(c, next)
    }

    fun scheduleAll(c: Context) {
        val a = items(c)
        for (i in 0 until a.length()) {
            val item = a.optJSONObject(i) ?: continue
            if (item.optLong("timestamp", 0L) > System.currentTimeMillis()) arm(c, item)
        }
    }

    fun notify(c: Context, item: JSONObject) {
        ensureChannels(c)
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) return
        val mode = item.optString("mode", "notification")
        val channel = when (mode) {
            "sound" -> CH_SOUND
            "both" -> CH_BOTH
            else -> CH_SILENT
        }
        val title = item.optString("title", "یادآوری")
        val note = item.optString("note", "")
        val openIntent = c.packageManager.getLaunchIntentForPackage(c.packageName)
        val content = if (note.isBlank()) "زمان انجام کار فرا رسیده است." else note
        val builder = NotificationCompat.Builder(c, channel)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(content)
            .setStyle(NotificationCompat.BigTextStyle().bigText(if (note.isBlank()) content else "$content\nزمان انجام کار فرا رسیده است."))
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setWhen(item.optLong("timestamp", System.currentTimeMillis()))
        if (openIntent != null) {
            val pi = PendingIntent.getActivity(c, requestCode(item.optString("id")) + 900000, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            builder.setContentIntent(pi)
        }
        try { NotificationManagerCompat.from(c).notify(requestCode(item.optString("id")), builder.build()) }
        catch (_: SecurityException) { android.util.Log.w("OfoqReminder", "Notification permission is not granted") }
    }

    private fun ensureChannels(c: Context) {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = c.getSystemService(NotificationManager::class.java)
        val alarmSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
        val alarmAttrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        val silent = NotificationChannel(CH_SILENT, "یادآوری‌های بی‌صدا", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "یادآوری کارها بدون پخش صدا"
            setSound(null, null)
            enableVibration(false)
        }
        val sound = NotificationChannel(CH_SOUND, "یادآوری همراه زنگ", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "پخش صدای هشدار هنگام یادآوری"
            setSound(alarmSound, alarmAttrs)
            enableVibration(false)
        }
        val both = NotificationChannel(CH_BOTH, "یادآوری با زنگ و لرزش", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "اعلان همراه صدای هشدار و لرزش"
            setSound(alarmSound, alarmAttrs)
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 350, 180, 350)
        }
        nm.createNotificationChannels(listOf(silent, sound, both))
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, intent: Intent) {
        val id = intent.getStringExtra("id") ?: return
        val a = c.getSharedPreferences("ofoq_personal_reminders", Context.MODE_PRIVATE)
        val arr = try { JSONArray(a.getString("items", "[]") ?: "[]") } catch (_: Exception) { JSONArray() }
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            if (item.optString("id") == id) {
                ReminderScheduler.notify(c, item)
                return
            }
        }
    }
}
