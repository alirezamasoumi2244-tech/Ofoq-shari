package com.ofoqshari.bz

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.ComponentName
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.OpenableColumns
import android.provider.Settings
import android.view.WindowManager
import androidx.activity.result.ActivityResult
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.PermissionCallback
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import java.io.File

@CapacitorPlugin(
    name = "AzanPlugin",
    permissions = [Permission(alias = "location", strings = [Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION])]
)
class AzanPlugin : Plugin() {

    @PluginMethod
    fun schedule(call: PluginCall) {
        try {
            val events = call.getString("events") ?: "[]"
            val config = call.getString("config") ?: "{}"
            AzanCore.save(context, events, config)
            val cfg = org.json.JSONObject(config)
            try { WeatherWorker.sync(context, cfg) }
            catch (e: Exception) { android.util.Log.w("AzanPlugin", "Weather worker scheduling skipped", e) }
            try { SchoolClosureWorker.sync(context, cfg) }
            catch (e: Exception) { android.util.Log.w("AzanPlugin", "School worker scheduling skipped", e) }
            AzanCore.scheduleNext(context)
            call.resolve(JSObject().put("count", JSONArray(events).length()))
        } catch (e: Exception) { call.reject(e.message ?: "schedule failed") }
    }

    @PluginMethod
    fun play(call: PluginCall) {
        try {
            val i = Intent(context, AzanService::class.java)
                .putExtra("test", true)
                .putExtra("path", call.getString("path") ?: "")
                .putExtra("volume", call.getFloat("volume") ?: 0.8f)
            ContextCompat.startForegroundService(context, i)
            call.resolve()
        } catch (e: Exception) { call.reject(e.message ?: "play failed") }
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        try { context.startService(Intent(context, AzanService::class.java).setAction(AzanService.ACTION_STOP)) } catch (_: Exception) {}
        call.resolve()
    }

    @PluginMethod
    fun importAudio(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply { addCategory(Intent.CATEGORY_OPENABLE); type = "audio/*" }
        startActivityForResult(call, intent, "audioPicked")
    }

    @ActivityCallback
    fun audioPicked(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val uri: Uri? = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null) { call.reject("انتخاب لغو شد"); return }
        try {
            val id = (call.getString("id") ?: "x").filter { it.isLetterOrDigit() }
            val out = File(File(context.filesDir, "azan").apply { mkdirs() }, "azan_$id.audio")
            val input = context.contentResolver.openInputStream(uri) ?: run { call.reject("فایل خوانده نشد"); return }
            input.use { ins -> out.outputStream().use { ins.copyTo(it) } }
            if (out.length() < 1000) { out.delete(); call.reject("فایل خالی یا نامعتبر است"); return }
            var name = ""
            context.contentResolver.query(uri, null, null, null, null)?.use { c ->
                if (c.moveToFirst()) { val ix = c.getColumnIndex(OpenableColumns.DISPLAY_NAME); if (ix >= 0) name = c.getString(ix) ?: "" }
            }
            call.resolve(JSObject().put("path", out.absolutePath).put("name", name))
        } catch (e: Exception) { call.reject(e.message ?: "import failed") }
    }

    @PluginMethod
    fun askNotifications(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 7001)
        }
        call.resolve(JSObject().put("notifications", NotificationManagerCompat.from(context).areNotificationsEnabled()))
    }

    @PluginMethod
    fun askLocation(call: PluginCall) {
        val fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (fine || coarse) {
            call.resolve(JSObject().put("granted", true).put("precise", fine))
            return
        }
        requestPermissionForAlias("location", call, "locationPermsCallback")
    }

    @PermissionCallback
    private fun locationPermsCallback(call: PluginCall) {
        val fine = getPermissionState("location") == com.getcapacitor.PermissionState.GRANTED
        val coarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        call.resolve(JSObject().put("granted", fine || coarse).put("precise", fine))
    }

    @PluginMethod
    fun status(call: PluginCall) {
        val pm = context.getSystemService(PowerManager::class.java)
        call.resolve(JSObject()
            .put("notifications", NotificationManagerCompat.from(context).areNotificationsEnabled())
            .put("ignoringBattery", pm.isIgnoringBatteryOptimizations(context.packageName))
            .put("fullScreen", canFullScreen()))
    }

    private fun canFullScreen(): Boolean =
        if (Build.VERSION.SDK_INT >= 34) context.getSystemService(NotificationManager::class.java).canUseFullScreenIntent() else true

    /** Tells the web UI whether the azan is playing right now (it then shows the azan screen). */
    @PluginMethod
    fun state(call: PluginCall) {
        call.resolve(JSObject()
            .put("playing", AzanService.playing).put("muted", AzanService.muted)
            .put("name", AzanService.name).put("startedAt", AzanService.startedAt)
            .put("dur", AzanService.duration).put("pos", if (AzanService.playing) AzanService.position() else 0)
            .put("volume", AzanService.volume.toDouble()))
    }

    /** Change the volume of the azan that is playing right now (0.05 – 1.0). */
    @PluginMethod
    fun volume(call: PluginCall) {
        val v = (call.getFloat("v") ?: 1f).coerceIn(0.05f, 1f)
        try { context.startService(Intent(context, AzanService::class.java).setAction(AzanService.ACTION_VOLUME).putExtra("v", v)) } catch (_: Exception) {}
        call.resolve()
    }

    /** Native vibration. pattern = "30" or "60,70,60" (vibrate, pause, vibrate … in ms). */
    @PluginMethod
    fun vibrate(call: PluginCall) {
        val raw = call.getString("pattern") ?: "30"
        val pat = raw.split(",").mapNotNull { it.trim().toLongOrNull() }.toLongArray()
        val has = AzanCore.vibrator(context)?.hasVibrator() == true
        val ok = if (has) AzanCore.vibrate(context, pat) else false
        call.resolve(JSObject().put("ok", ok).put("has", has))
    }

    @PluginMethod
    fun mute(call: PluginCall) {
        val on = call.getBoolean("on", true) ?: true
        try { context.startService(Intent(context, AzanService::class.java).setAction(AzanService.ACTION_MUTE).putExtra("on", on)) } catch (_: Exception) {}
        call.resolve()
    }

    /** Keeps the screen on while the azan screen shows the playing azan. */
    @PluginMethod
    fun keepAwake(call: PluginCall) {
        val on = call.getBoolean("on", false) ?: false
        activity.runOnUiThread {
            if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
        call.resolve()
    }

    @PluginMethod
    fun fullScreenSettings(call: PluginCall) {
        try {
            if (Build.VERSION.SDK_INT >= 34)
                activity.startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + context.packageName)))
            else appSettings(call)
        } catch (e: Exception) { activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.packageName))) }
        call.resolve()
    }

    @PluginMethod
    fun batterySettings(call: PluginCall) {
        try {
            activity.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + context.packageName)))
        } catch (e: ActivityNotFoundException) {
            activity.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        }
        call.resolve()
    }

    @PluginMethod
    fun autoStartSettings(call: PluginCall) {
        try {
            val miui = Intent().setComponent(
                ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            try {
                activity.startActivity(miui)
            } catch (_: Exception) {
                val fallback = Intent("miui.intent.action.OP_AUTO_START")
                    .setPackage("com.miui.securitycenter")
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                try { activity.startActivity(fallback) }
                catch (_: Exception) {
                    activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.packageName)))
                }
            }
            call.resolve()
        } catch (e: Exception) { call.reject(e.message ?: "auto-start settings unavailable") }
    }

    @PluginMethod
    fun appSettings(call: PluginCall) {
        activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.packageName)))
        call.resolve()
    }

    @PluginMethod
    fun openUrl(call: PluginCall) {
        try {
            val url = call.getString("url") ?: run { call.reject("url required"); return }
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            activity.startActivity(intent)
            call.resolve()
        } catch (e: Exception) { call.reject(e.message ?: "openUrl failed") }
    }

    /* ---------- تبلیغات Adivery: بنرهای همسان و ویدیویی بینابینی ----------
     * جایگاه‌های همسان در AzanAds و جایگاه‌های ویدیویی در AzanInterstitialAds مدیریت می‌شوند. */

    /** روشن کردن موتور تبلیغ (idempotent؛ از هر رندر صفحهٔ وب صدا زده می‌شود). */
    @PluginMethod
    fun adsShow(call: PluginCall) {
        try {
            val wv = try { bridge?.webView } catch (_: Exception) { null }
            AzanAds.show(activity, wv)
            call.resolve(JSObject().put("ok", true))
        } catch (e: Exception) {
            // هیچ‌وقت نباید رابط کاربری را بترکاند؛ بی‌صدا رد شو
            call.resolve(JSObject().put("ok", false).put("error", e.message ?: "ads error"))
        }
    }

    /** دیگر کاربردی نیست (از نسخه ۲.۲.۰ جای تبلیغ‌ها خودکار است)؛ برای سازگاری نگه داشته شد. */
    @PluginMethod
    fun adsHide(call: PluginCall) {
        try { AzanAds.hide() } catch (_: Exception) {}
        call.resolve()
    }

    /** Shows a rewarded video and resolves true only when Adivery confirms the reward. */
    @PluginMethod
    fun showRewarded(call: PluginCall) {
        try {
            AzanRewardedAds.show(activity, call.getString("placementId") ?: "233d3469-bd9f-49d3-8476-c8dd6fc94cf8") { rewarded ->
                call.resolve(JSObject().put("rewarded", rewarded))
            }
        } catch (e: Exception) {
            call.resolve(JSObject().put("rewarded", false).put("error", e.message ?: "rewarded ad error"))
        }
    }

    /** Shows a preloaded Adivery interstitial; if unavailable, the caller continues immediately. */
    @PluginMethod
    fun showInterstitial(call: PluginCall) {
        val placementId = call.getString("placementId")
        if (placementId.isNullOrBlank()) {
            call.resolve(JSObject().put("shown", false))
            return
        }
        try {
            AzanInterstitialAds.show(activity, placementId) { shown ->
                call.resolve(JSObject().put("shown", shown))
            }
        } catch (_: Exception) {
            call.resolve(JSObject().put("shown", false))
        }
    }

    @PluginMethod
    fun weatherUpdate(call: PluginCall) {
        try {
            val city = call.getString("city") ?: "شهر انتخاب‌شده"
            val lat = call.getDouble("lat") ?: return call.reject("latitude required")
            val lon = call.getDouble("lon") ?: return call.reject("longitude required")
            val temp = call.getDouble("temperature") ?: 0.0
            val code = call.getInt("code") ?: -1
            val desc = when (code) {
                0 -> "آسمان صاف"
                1, 2, 3 -> "کمی تا نیمه‌ابری"
                45, 48 -> "مه‌آلود"
                in 51..67, in 80..82 -> "بارانی"
                in 71..77, in 85..86 -> "برفی"
                in 95..99 -> "رعدوبرق"
                else -> "وضعیت هوا"
            }
            val prefs = context.getSharedPreferences("ofoq_weather", android.content.Context.MODE_PRIVATE)
            prefs.edit().putString("city", city).putString("lat", lat.toString()).putString("lon", lon.toString())
                .putString("temperature", temp.toInt().toString()).putString("description", desc)
                .putString("updated", "به‌روزرسانی از افق شرعی").putBoolean("alerts_enabled", prefs.getBoolean("alerts_enabled", true)).apply()
            WeatherWorker.sync(context, AzanCore.config(context))
            call.resolve(JSObject().put("ok", true))
        } catch (e: Exception) { call.reject(e.message ?: "weather update failed") }
    }

    @PluginMethod
    fun weatherAlerts(call: PluginCall) {
        val enabled = call.getBoolean("enabled", true) ?: true
        val cfg = AzanCore.config(context)
        cfg.put("weatherEnabled", enabled)
        AzanCore.prefs(context).edit().putString("config", cfg.toString()).apply()
        WeatherWorker.sync(context, cfg)
        call.resolve(JSObject().put("enabled", enabled))
    }

}
