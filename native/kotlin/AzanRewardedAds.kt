package com.ofoqshari.bz

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.adivery.sdk.Adivery
import com.adivery.sdk.AdiveryListener

/** Rewarded video placement used only to unlock date conversion after a completed view. */
object AzanRewardedAds {
    private const val TAG = "AzanRewardedAds"
    private const val PLACEMENT_ID = "233d3469-bd9f-49d3-8476-c8dd6fc94cf8"
    private const val LOAD_TIMEOUT_MS = 45_000L

    private val main = Handler(Looper.getMainLooper())
    private var appContext: Context? = null
    private var activeActivity: Activity? = null
    private var pendingResult: ((Boolean) -> Unit)? = null
    private var timeout: Runnable? = null
    private var listenerAttached = false
    private var showing = false

    private val listener = object : AdiveryListener() {
        override fun onRewardedAdLoaded(placementId: String) {
            if (placementId != PLACEMENT_ID) return
            main.post { if (pendingResult != null && !showing) showLoaded() }
        }

        override fun onRewardedAdShown(placementId: String) {
            if (placementId != PLACEMENT_ID) return
            main.post {
                showing = true
                // The timeout is only for loading/showing startup. Never expire a valid
                // reward request while the user is watching the video.
                timeout?.let(main::removeCallbacks)
                timeout = null
            }
        }

        override fun onRewardedAdClosed(placementId: String, isRewarded: Boolean) {
            if (placementId != PLACEMENT_ID) return
            main.post {
                complete(isRewarded)
                appContext?.let { prepare(it) }
            }
        }

        override fun log(placementId: String, message: String) {
            if (placementId != PLACEMENT_ID) return
            Log.d(TAG, message)
            if (message.contains("error", true) || message.contains("fail", true) || message.contains("خطا")) {
                main.post { if (pendingResult != null && !showing) complete(false) }
            }
        }
    }

    fun initialize(context: Context) {
        main.post {
            val app = context.applicationContext
            appContext = app
            try {
                if (!listenerAttached) {
                    Adivery.addPlacementListener(PLACEMENT_ID, listener)
                    listenerAttached = true
                }
                if (!Adivery.isLoaded(PLACEMENT_ID)) prepare(app)
            } catch (e: Exception) {
                Log.w(TAG, "Could not initialize rewarded placement", e)
            }
        }
    }

    fun show(activity: Activity?, callback: (Boolean) -> Unit) {
        main.post {
            if (activity == null || pendingResult != null) {
                callback(false)
                return@post
            }
            activeActivity = activity
            pendingResult = callback
            timeout = Runnable { complete(false) }
            main.postDelayed(timeout!!, LOAD_TIMEOUT_MS)
            try {
                if (Adivery.isLoaded(PLACEMENT_ID)) showLoaded()
                else Adivery.prepareRewardedAd(activity, PLACEMENT_ID)
            } catch (e: Exception) {
                Log.w(TAG, "Could not request rewarded video", e)
                complete(false)
            }
        }
    }

    private fun showLoaded() {
        if (pendingResult == null || showing) return
        val activity = activeActivity
        if (activity == null) {
            complete(false)
            return
        }
        try {
            if (!Adivery.isLoaded(PLACEMENT_ID)) {
                Adivery.prepareRewardedAd(activity, PLACEMENT_ID)
                return
            }
            showing = true
            Adivery.showAd(PLACEMENT_ID)
        } catch (e: Exception) {
            showing = false
            Log.w(TAG, "Could not show rewarded video", e)
            complete(false)
        }
    }

    private fun prepare(context: Context) {
        try {
            if (!Adivery.isLoaded(PLACEMENT_ID)) Adivery.prepareRewardedAd(context, PLACEMENT_ID)
        } catch (e: Exception) {
            Log.w(TAG, "Could not preload rewarded video", e)
        }
    }

    private fun complete(rewarded: Boolean) {
        val callback = pendingResult ?: return
        pendingResult = null
        timeout?.let(main::removeCallbacks)
        timeout = null
        activeActivity = null
        showing = false
        try { callback(rewarded) } catch (e: Exception) {
            Log.w(TAG, "Reward callback failed", e)
        }
    }
}
