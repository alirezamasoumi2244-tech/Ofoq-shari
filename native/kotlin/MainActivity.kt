package com.ofoqshari.bz

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.WindowManager
import com.adivery.sdk.Adivery
import com.getcapacitor.BridgeActivity
import androidx.work.WorkManager

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(AzanPlugin::class.java)
        super.onCreate(savedInstanceState)
        try {
            Adivery.setLoggingEnabled(true)
            Adivery.configure(application, "4a24d53f-b4ae-47dc-a3a3-7417ed51894f")
            AzanAds.setSdkState("configure موفق")
            Log.i("AzanAds", "Adivery configured")
            AzanInterstitialAds.initialize(application)
            AzanRewardedAds.initialize(application)
        } catch (e: Exception) {
            AzanAds.setSdkState("خطای راه‌اندازی: ${e.javaClass.simpleName}: ${e.message ?: "بدون توضیح"}")
            Log.e("AzanAds", "Adivery initialization failed", e)
        }
        AzanAds.show(this, bridge?.webView)
        // Disable and cancel any update checks scheduled by older builds.
        WorkManager.getInstance(applicationContext).cancelUniqueWork("ofoq_app_update_check_periodic")
        WorkManager.getInstance(applicationContext).cancelUniqueWork("ofoq_app_update_check_initial")
        AnnouncementWorker.sync(applicationContext)
        handleAzan(intent)
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        val webView = bridge?.webView
        if (webView == null) {
            finish()
            return
        }
        webView.evaluateJavascript(
            "(function(){ return window.handleAndroidBack ? window.handleAndroidBack() : false; })()"
        ) { result ->
            if (result == "false" || result == "null") finish()
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleAzan(intent)
    }

    private fun handleAzan(intent: Intent?) {
        if (intent?.getBooleanExtra("azan", false) != true) return
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    override fun onStop() {
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        AnnouncementWorker.scheduleBackgroundCheck(applicationContext)
        super.onStop()
    }

    override fun onDestroy() {
        try { AzanAds.destroy() } catch (_: Exception) {}
        super.onDestroy()
    }
}
