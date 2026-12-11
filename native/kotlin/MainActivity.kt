package com.ofoqshari.bz

import android.content.Intent
import android.graphics.Color
import android.view.View
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.WindowManager
import androidx.core.view.WindowCompat
import com.adivery.sdk.Adivery
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(AzanPlugin::class.java)
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        // Transparent status bar: let the light app background continue behind system icons.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            window.statusBarColor = Color.TRANSPARENT
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            window.decorView.systemUiVisibility =
                window.decorView.systemUiVisibility or View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
        }
        try {
            Adivery.setLoggingEnabled(true)
            Adivery.configure(application, "4a24d53f-b4ae-47dc-a3a3-7417ed51894f")
            AzanAds.setSdkState("configure موفق")
            Log.i("AzanAds", "Adivery configured")
            AzanInterstitialAds.initialize(application)
        } catch (e: Exception) {
            AzanAds.setSdkState("خطای راه‌اندازی: ${e.javaClass.simpleName}: ${e.message ?: "بدون توضیح"}")
            Log.e("AzanAds", "Adivery initialization failed", e)
        }
        AzanAds.show(this, bridge?.webView)
        handleAzan(intent)
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        bridge?.webView?.evaluateJavascript(
            "window.handleAndroidBack ? window.handleAndroidBack() : false"
        ) { value ->
            if (value == "false" || value == null) finish()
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

    override fun onResume() {
        super.onResume()
        // Refresh school closures immediately whenever the app returns to the foreground.
        AnnouncementWorker.sync(applicationContext)
        bridge?.webView?.post {
            bridge?.webView?.evaluateJavascript("if (window.checkVpnAndLock) { window.checkVpnAndLock(); }", null)
        }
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
