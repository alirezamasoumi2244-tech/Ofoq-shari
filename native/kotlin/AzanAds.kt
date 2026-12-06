package com.ofoqshari.bz

import android.app.Activity
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.AbsoluteLayout
import android.widget.FrameLayout
import android.widget.TextView
import com.adivery.sdk.AdiveryAdListener
import com.adivery.sdk.AdiveryNativeAdView
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener

/** Adivery Native-only placements for Ofoq Shari. */
object AzanAds {
    private const val TAG = "AzanAds"
    private const val HOME_PLACEMENT = "4177bf43-7574-443c-b930-acb5775cf6aa"
    private const val CALENDAR_PLACEMENT = "b717f4e8-669a-4da9-bd10-fb84aa9afb0f"
    private val AZAN_PLACEMENTS = listOf(
        "8eec5f96-9daf-4936-92b5-ace6239f6164",
        "3391098b-2a21-4b5a-a870-560ea156ac10",
        "125131a5-5a61-4402-85e3-ef9228910bd8",
        "ca80369f-f3ef-4e91-91d4-a514706cfb9d"
    )
    private const val RETRY_MS = 30_000L
    private const val REFRESH_MS = 30_000L
    private const val JS_RECTS = "window.__azanAdRects ? window.__azanAdRects() : 'null'"

    private class Slot(val name: String, val placementId: String) {
        var visible = false
        var pageVisible = false
        var loaded = false
        var loading = false
        var lastError: String? = null
        var wrap: FrameLayout? = null
        var adView: AdiveryNativeAdView? = null
        var status: TextView? = null
        var retry: Runnable? = null
        var refresh: Runnable? = null
        var lastRect: IntArray? = null
        var broughtToFront = false
    }

    private val main = Handler(Looper.getMainLooper())
    private var activity: Activity? = null
    private var webView: WebView? = null
    private val homeSlot = Slot("home", HOME_PLACEMENT)
    private val calendarSlot = Slot("calendar", CALENDAR_PLACEMENT)
    private val azanSlots = AZAN_PLACEMENTS.mapIndexed { i, id -> Slot("azan${i+1}", id) }
    private val allSlots get() = listOf(homeSlot, calendarSlot) + azanSlots
    private var attached = false
    private var bridgeAttached = false
    private var active = false
    private var refreshHomeOnNextLayout = false
    @Volatile private var sdkState = "وضعیت SDK هنوز ثبت نشده"

    fun setSdkState(value: String) { sdkState = value }

    class RectsBridge {
        @JavascriptInterface fun onRects(json: String?) = onRectsFromWeb(json)
        @JavascriptInterface fun log(message: String?) = Log.d(TAG, "[web] ${message ?: ""}")
    }

    fun onRectsFromWeb(json: String?) { main.post { applyRects(json) } }

    fun show(act: Activity, wv: WebView?) {
        activity = act
        webView = wv ?: findWebView(act)
        ensureViews(act)
        active = true
        refreshHomeOnNextLayout = true
        readRectsViaJs()
    }

    fun hide() {
        active = false
        allSlots.forEach {
            it.visible = false
            it.refresh?.let(main::removeCallbacks)
            it.refresh = null
            it.wrap?.visibility = View.GONE
        }
    }

    fun destroy() {
        active = false
        attached = false
        allSlots.forEach {
            it.retry?.let(main::removeCallbacks)
            it.retry = null
            it.refresh?.let(main::removeCallbacks)
            it.refresh = null
            it.adView = null
            it.wrap = null
            it.status = null
            it.loaded = false
            it.loading = false
            it.visible = false
            it.lastRect = null
            it.broughtToFront = false
        }
        webView = null
        activity = null
    }

    private fun ensureViews(act: Activity) {
        val wv = webView ?: findWebView(act) ?: return
        if (!attached) {
            allSlots.forEach { slot ->
                val frame = FrameLayout(act).apply {
                    layoutParams = AbsoluteLayout.LayoutParams(1, 1, 0, 0)
                    visibility = View.GONE
                    background = GradientDrawable().apply {
                        setColor(Color.rgb(36, 28, 20))
                        cornerRadius = 14f * act.resources.displayMetrics.density
                    }
                }
                val status = TextView(act).apply {
                    layoutParams = FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        Gravity.CENTER
                    )
                    text = ""
                    textSize = 10f
                    maxLines = 8
                    setTextIsSelectable(true)
                    setTextColor(Color.LTGRAY)
                    gravity = Gravity.CENTER
                    setPadding(12, 4, 12, 4)
                }
                val ad = LayoutInflater.from(act).inflate(
                    com.ofoqshari.bz.R.layout.adivery_native_slot, frame, false
                ) as AdiveryNativeAdView
                ad.visibility = View.GONE
                frame.addView(status)
                frame.addView(ad, FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
                ))
                slot.wrap = frame
                slot.status = status
                slot.adView = ad
                ad.setPlacementId(slot.placementId)
                ad.setListener(object : AdiveryAdListener() {
                    override fun onAdLoaded() {
                        main.post {
                            slot.loaded = true
                            slot.loading = false
                            slot.status?.visibility = View.GONE
                            slot.adView?.visibility = View.VISIBLE
                            notifySlotState(slot, true)
                            scheduleRefresh(slot)
                            Log.i(TAG, "[${slot.name}] Native ad loaded placement=${slot.placementId}")
                        }
                    }
                    override fun onAdShown() {
                        Log.i(TAG, "[${slot.name}] Native ad shown")
                    }
                    override fun onAdClicked() {
                        Log.i(TAG, "[${slot.name}] Native ad clicked")
                    }
                    override fun onError(reason: String) {
                        main.post {
                            slot.loaded = false
                            slot.loading = false
                            slot.refresh?.let(main::removeCallbacks)
                            slot.refresh = null
                            slot.adView?.visibility = View.GONE
                            showError(slot, reason, "callback onError")
                            scheduleRetry(slot)
                            Log.e(TAG, "[${slot.name}] Adivery error: $reason")
                        }
                    }
                })
                // Each SDK view is a child of the WebView and occupies its exact DOM slot.
                wv.addView(frame, AbsoluteLayout.LayoutParams(1, 1, 0, 0))
            }
            attached = true
        }
        if (!bridgeAttached) {
            try {
                wv.addJavascriptInterface(RectsBridge(), "AzanAdsBridge")
                bridgeAttached = true
            } catch (e: Exception) { Log.e(TAG, "bridge attach failed", e) }
        }
    }

    private fun readRectsViaJs() {
        try { webView?.evaluateJavascript(JS_RECTS) { applyRects(it) } }
        catch (e: Exception) { Log.w(TAG, "evaluateJavascript failed: ${e.message}") }
    }

    private fun notifySlotState(slot: Slot, loaded: Boolean) {
        val name = JSONObject.quote(slot.name)
        val script = "window.OfoqAdsBridge && window.OfoqAdsBridge.setLoaded(" + name + "," + loaded + ");"
        try { webView?.evaluateJavascript(script, null) }
        catch (_: Exception) { Log.w(TAG, "slot visibility bridge failed") }
    }

    private fun applyRects(result: String?) {
        if (!active) return
        val wv = webView ?: return
        var home: IntArray? = null
        var calendar: IntArray? = null
        var azan: JSONArray? = null
        var page = ""
        var azanActive = false
        try {
            var value: Any? = JSONTokener(result ?: "null").nextValue()
            if (value is String) value = JSONTokener(value).nextValue()
            if (value is JSONObject) {
                home = rectOf(value.optJSONArray("home"))
                calendar = rectOf(value.optJSONArray("calendar"))
                azan = value.optJSONArray("azan")
                page = value.optString("page", "")
                azanActive = azan != null
            }
        } catch (e: Exception) { Log.w(TAG, "rect parse failed: " + e.message) }

        if (page == "home") {
            if (!homeSlot.pageVisible && homeSlot.loaded) notifySlotState(homeSlot, true)
            homeSlot.pageVisible = true
            if (homeSlot.loaded) scheduleRefresh(homeSlot)
            if (refreshHomeOnNextLayout && homeSlot.loaded) {
                homeSlot.loaded = false
                homeSlot.adView?.visibility = View.GONE
                notifySlotState(homeSlot, false)
            }
            refreshHomeOnNextLayout = false
            homeSlot.visible = true
            if (!homeSlot.loaded && !homeSlot.loading && homeSlot.retry == null) load(homeSlot)
        } else {
            homeSlot.pageVisible = false
            homeSlot.visible = false
            cancelRefresh(homeSlot)
        }

        if (page == "calendar") {
            if (!calendarSlot.pageVisible && calendarSlot.loaded) notifySlotState(calendarSlot, true)
            calendarSlot.pageVisible = true
            calendarSlot.visible = true
            if (calendarSlot.loaded) scheduleRefresh(calendarSlot)
            if (!calendarSlot.loaded && !calendarSlot.loading && calendarSlot.retry == null) load(calendarSlot)
        } else {
            calendarSlot.pageVisible = false
            calendarSlot.visible = false
            cancelRefresh(calendarSlot)
            calendarSlot.wrap?.visibility = View.GONE
        }

        if (azanActive) {
            azanSlots.forEach { slot ->
                if (!slot.pageVisible && slot.loaded) notifySlotState(slot, true)
                slot.pageVisible = true
                slot.visible = true
                if (slot.loaded) scheduleRefresh(slot)
                if (!slot.loaded && !slot.loading && slot.retry == null) load(slot)
            }
        } else {
            azanSlots.forEach { slot ->
                slot.pageVisible = false
                slot.visible = false
                cancelRefresh(slot)
                slot.wrap?.visibility = View.GONE
            }
        }

        place(homeSlot, home, wv.width, wv.height, wv.scrollX, wv.scrollY)
        place(calendarSlot, calendar, wv.width, wv.height, wv.scrollX, wv.scrollY)
        if (page == "home") homeSlot.visible = true
        azanSlots.forEachIndexed { index, slot ->
            place(slot, rectOf(azan?.optJSONArray(index)), wv.width, wv.height, wv.scrollX, wv.scrollY)
            if (azanActive) {
                // Refresh every azan placement while the azan page is open,
                // including slots currently outside the visible scroll area.
                slot.visible = true
                if (!slot.loaded && !slot.loading && slot.retry == null) load(slot)
                if (slot.loaded) scheduleRefresh(slot)
            }
        }
    }
    private fun rectOf(a: JSONArray?): IntArray? {
        if (a == null || a.length() != 4) return null
        val l=a.optDouble(0); val t=a.optDouble(1); val w=a.optDouble(2); val h=a.optDouble(3)
        if (w < 10 || h < 10) return null
        val d = activity?.resources?.displayMetrics?.density ?: 1f
        return intArrayOf((l*d).toInt(), (t*d).toInt(), (w*d).toInt(), (h*d).toInt())
    }

    private fun onScreen(r: IntArray, width: Int, height: Int, scrollX: Int, scrollY: Int): Boolean {
        val left = maxOf(r[0], 0)
        val right = minOf(r[0] + r[2], width)
        val top = maxOf(r[1], 0)
        val bottom = minOf(r[1] + r[3], height)
        return right - left >= 12 && bottom - top >= 12
    }

    /**
     * JavaScript reports getBoundingClientRect() in viewport coordinates.
     * WebView child views, however, are laid out in the WebView content coordinate
     * space and are shifted by the parent's own scroll during drawing. Add the
     * WebView scroll offsets here to cancel that automatic shift. Nested #azanScreen
     * scrolling is already reflected in getBoundingClientRect() and is not added again.
     */
    @Suppress("DEPRECATION")
    private fun move(v: View, r: IntArray, scrollX: Int, scrollY: Int) {
        val parent = webView ?: return
        val contentLeft = r[0] + scrollX
        val contentTop = r[1] + scrollY
        val slot = allSlots.firstOrNull { it.wrap === v }
        val previous = slot?.lastRect
        if (previous == null || previous[0] != contentLeft || previous[1] != contentTop ||
            previous[2] != r[2] || previous[3] != r[3]) {
            parent.updateViewLayout(
                v,
                AbsoluteLayout.LayoutParams(r[2], r[3], contentLeft, contentTop)
            )
            slot?.lastRect = intArrayOf(contentLeft, contentTop, r[2], r[3])
        }
        if (v.visibility != View.VISIBLE) v.visibility = View.VISIBLE
    }

    private fun place(slot: Slot, r: IntArray?, width: Int, height: Int, scrollX: Int, scrollY: Int) {
        val frame = slot.wrap ?: return
        if (r == null || !onScreen(r, width, height, scrollX, scrollY)) {
            frame.visibility = View.GONE
            slot.visible = false
            return
        }
        move(frame, r, scrollX, scrollY)
        if (!slot.broughtToFront) {
            frame.bringToFront()
            frame.elevation = 1f
            slot.broughtToFront = true
        }
        slot.visible = true
        load(slot)
    }

    private fun load(slot: Slot) {
        if (!slot.visible || slot.loaded || slot.loading) return
        slot.retry?.let(main::removeCallbacks); slot.retry=null
        val ad=slot.adView ?: return
        slot.loading=true
        // Keep the ad area visually silent while the SDK request is pending.
        slot.status?.visibility=View.GONE
        try { ad.loadAd() }
        catch (e: Exception) {
            slot.loading=false
            notifySlotState(slot, false)
            showError(slot, "${e.javaClass.simpleName}: ${e.message ?: "بدون توضیح"}", "فراخوانی loadAd")
            scheduleRetry(slot)
        }
    }

    private fun showError(slot: Slot, reason: String, stage: String) {
        // Diagnostics stay in Logcat; never expose SDK errors or loading text to users.
        slot.status?.visibility = View.GONE
        slot.lastError = reason
        Log.w(TAG, "[" + slot.name + "] ad request failed at " + stage + ": " + reason + "; retry in " + RETRY_MS + "ms")
    }

    /** Refresh each azan placement every 30 seconds while its page is open, even off-screen. */
    private fun scheduleRefresh(slot: Slot) {
        if (slot.refresh != null || !active || !slot.pageVisible || !slot.loaded) return
        val r = Runnable {
            slot.refresh = null
            if (!active || !slot.pageVisible || !slot.loaded || slot.loading) return@Runnable
            val ad = slot.adView ?: return@Runnable
            slot.loading = true
            try {
                ad.loadAd()
            } catch (e: Exception) {
                slot.loading = false
                slot.loaded = false
                ad.visibility = View.GONE
                notifySlotState(slot, false)
                showError(slot, "${e.javaClass.simpleName}: ${e.message ?: "بدون توضیح"}", "رفرش تبلیغ")
                scheduleRetry(slot)
            }
        }
        slot.refresh = r
        main.postDelayed(r, REFRESH_MS)
    }

    private fun cancelRefresh(slot: Slot) {
        slot.refresh?.let(main::removeCallbacks)
        slot.refresh = null
    }

    private fun scheduleRetry(slot: Slot) {
        slot.retry?.let(main::removeCallbacks)
        val r=Runnable { if (slot.visible && !slot.loaded && !slot.loading) load(slot) }
        slot.retry=r
        main.postDelayed(r,RETRY_MS)
    }

    private fun findWebView(act: Activity): WebView? =
        try { searchWebView(act.findViewById(android.R.id.content)) } catch (_: Exception) { null }

    private fun searchWebView(v: View?): WebView? {
        if (v is WebView) return v
        if (v is ViewGroup) for (i in 0 until v.childCount) searchWebView(v.getChildAt(i))?.let { return it }
        return null
    }
}
