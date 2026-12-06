package com.ofoqshari.bz

import android.app.Activity
import android.util.Log
import com.adivery.sdk.Adivery
import com.adivery.sdk.AdiveryListener

/**
 * Preloads one Adivery interstitial placement for each feature.
 * Navigation is fail-open: if an interstitial is not ready, the requested screen opens normally.
 */
object OfoqInterstitialAds {
    private const val TAG = "OfoqInterstitial"
    private val placements = mapOf(
        "mosques" to "f43a9d84-2f35-4de1-9a14-ab06415df30a",
        "quran" to "177a34de-4685-4cc2-ad50-8992b1cc1654",
        "weather" to "4350147d-b3a4-4c5c-8ace-d8bd7fe32225",
        "convert" to "6bc6bafb-f39e-4060-8b66-6b949b8b8cf8"
    )
    private val registered = mutableSetOf<String>()
    private val listeners = mutableMapOf<String, AdiveryListener>()

    fun initialize(activity: Activity) {
        placements.values.forEach { placementId ->
            if (registered.add(placementId)) {
                val listener = object : AdiveryListener() {
                    override fun onInterstitialAdLoaded(placementId: String) {
                        Log.d(TAG, "Interstitial ready: $placementId")
                    }

                    override fun onInterstitialAdShown(placementId: String) {
                        Log.d(TAG, "Interstitial shown: $placementId")
                    }

                    override fun onInterstitialAdClosed(placementId: String) {
                        Log.d(TAG, "Interstitial closed: $placementId")
                    }

                    override fun log(placementId: String, message: String) {
                        Log.w(TAG, "$placementId: $message")
                    }
                }
                listeners[placementId] = listener
                try {
                    Adivery.addPlacementListener(placementId, listener)
                    Adivery.prepareInterstitialAd(activity, placementId)
                } catch (e: Exception) {
                    Log.w(TAG, "Could not register or preload $placementId", e)
                }
            }
        }
    }

    /** Returns true only when an already-loaded ad was actually handed to the SDK to show. */
    fun showIfReady(activity: Activity, feature: String): Boolean {
        val placementId = placements[feature] ?: return false
        return try {
            if (!Adivery.isLoaded(placementId)) {
                try { Adivery.prepareInterstitialAd(activity, placementId) } catch (_: Exception) {}
                false
            } else {
                Adivery.showAd(placementId)
                true
            }
        } catch (e: Exception) {
            Log.w(TAG, "Interstitial skipped for $feature", e)
            false
        }
    }
}
