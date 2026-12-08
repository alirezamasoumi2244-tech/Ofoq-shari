package com.ofoqshari.bz

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.adivery.sdk.Adivery
import com.adivery.sdk.AdiveryListener
import java.util.concurrent.ConcurrentHashMap

object AzanInterstitialAds {
    private const val TAG = "AzanInterstitialAds"
    private const val SHOW_TIMEOUT_MS = 120_000L
    private val placements = setOf(
        "f43a9d84-2f35-4de1-9a14-ab06415df30a",
        "177a34de-4685-4cc2-ad50-8992b1cc1654",
        "4350147d-b3a4-4c5c-8ace-d8bd7fe32225",
        "6bc6bafb-f39e-4060-8b66-6b949b8b8cf8"
    )
    private val main = Handler(Looper.getMainLooper())
    private data class Pending(
        val callback: (Boolean) -> Unit,
        var timeout: Runnable? = null
    )
    private val pending = ConcurrentHashMap<String, Pending>()
    @Volatile private var listenerReady = false

    fun initialize(context: Context) {
        if (!listenerReady) {
            synchronized(this) {
                if (!listenerReady) {
                    Adivery.addGlobalListener(object : AdiveryListener() {
                        override fun onInterstitialAdLoaded(placementId: String) {
                            Log.d(TAG, "Interstitial ready: $placementId")
                        }

                        override fun onInterstitialAdClosed(placementId: String) {
                            complete(placementId, true)
                            prepare(context.applicationContext, placementId)
                        }

                        override fun log(placementId: String, message: String) {
                            Log.w(TAG, "[$placementId] $message")
                            if (
                                message.contains("error", ignoreCase = true) ||
                                message.contains("fail", ignoreCase = true) ||
                                message.contains("خطا")
                            ) {
                                complete(placementId, false)
                            }
                        }
                    })
                    listenerReady = true
                }
            }
        }
        placements.forEach { prepare(context.applicationContext, it) }
    }

    fun show(activity: Activity?, placementId: String, callback: (Boolean) -> Unit) {
        if (activity == null || placementId !in placements || pending.isNotEmpty()) {
            callback(false)
            return
        }
        try {
            if (!Adivery.isLoaded(placementId)) {
                prepare(activity.applicationContext, placementId)
                callback(false)
                return
            }
            val item = Pending(callback)
            pending[placementId] = item
            val timeout = Runnable { complete(placementId, false) }
            item.timeout = timeout
            main.postDelayed(timeout, SHOW_TIMEOUT_MS)
            main.post {
                try {
                    Adivery.showAd(placementId)
                } catch (e: Exception) {
                    Log.w(TAG, "Could not show $placementId", e)
                    complete(placementId, false)
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Interstitial unavailable: $placementId", e)
            callback(false)
        }
    }

    private fun prepare(context: Context, placementId: String) {
        if (placementId !in placements) return
        main.post {
            try {
                if (!Adivery.isLoaded(placementId)) {
                    Adivery.prepareInterstitialAd(context.applicationContext, placementId)
                }
            } catch (e: Exception) {
                Log.w(TAG, "Could not prepare $placementId", e)
            }
        }
    }

    private fun complete(placementId: String, shown: Boolean) {
        main.post {
            val item = pending.remove(placementId) ?: return@post
            item.timeout?.let(main::removeCallbacks)
            try {
                item.callback(shown)
            } catch (_: Exception) {
            }
        }
    }
}
