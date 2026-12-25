package com.infinity.vendor

import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

/**
 * The card that floats over whatever the phone shows when a request arrives and the app is not in
 * front. Several requests wait in line: the oldest is on screen and each runs out on its own time.
 * Built in code, so it works with no JavaScript running.
 */
object RequestOverlay {
  private val main = Handler(Looper.getMainLooper())
  private var view: View? = null
  private var countdown: Runnable? = null

  private class Entry(val request: Request, val endAt: Long)

  private val queue = LinkedHashMap<String, Entry>() // only used on the main thread
  private var onScreen = ""
  private var changedAt = 0L // a tap already on its way must not answer the card that replaced it

  fun canShow(context: Context): Boolean = Settings.canDrawOverlays(context.applicationContext)

  /** `onFail` runs when the card cannot be drawn, so a notification can be posted instead. */
  fun show(context: Context, request: Request, onFail: () -> Unit) {
    val app = context.applicationContext
    main.post {
      queue[request.key] = Entry(request, System.currentTimeMillis() + request.lastsMs)
      if (!render(app)) {
        queue.remove(request.key)
        removeView(app)
        onFail()
      }
    }
  }

  fun remove(context: Context, key: String, after: (Boolean) -> Unit) {
    val app = context.applicationContext
    main.post {
      if (queue.remove(key) != null) {
        if (queue.isEmpty()) removeView(app) else render(app)
      }
      after(queue.isEmpty())
    }
  }

  fun hide() {
    main.post {
      queue.clear()
      view?.let { removeView(it.context) }
    }
  }

  private fun removeView(context: Context) {
    countdown?.let { main.removeCallbacks(it) }
    countdown = null
    view?.let { runCatching { context.getSystemService(WindowManager::class.java).removeView(it) } }
    view = null
    if (queue.isEmpty()) onScreen = ""
  }

  private fun render(app: Context): Boolean {
    queue.values.removeAll { it.endAt <= System.currentTimeMillis() }
    val head = queue.values.firstOrNull() ?: run {
      removeView(app)
      return true
    }
    val request = head.request
    if (onScreen.isNotEmpty() && onScreen != request.key) changedAt = System.currentTimeMillis()
    return runCatching {
      removeView(app)
      onScreen = request.key
      val density = app.resources.displayMetrics.density
      fun dp(value: Int) = (value * density).toInt()
      fun round(color: Int, radius: Int, stroke: Int? = null) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius).toFloat()
        if (stroke != null) setStroke(dp(1), stroke)
      }
      fun text(value: String, size: Float, color: Int, bold: Boolean = false, lines: Int = 1) = TextView(app).apply {
        text = value
        textSize = size
        setTextColor(color)
        maxLines = lines
        ellipsize = TextUtils.TruncateAt.END
        if (bold) typeface = Typeface.DEFAULT_BOLD
      }
      fun row(top: Int) = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(top) }
      val ink = Color.parseColor("#111827")
      val muted = Color.parseColor("#4B5563")

      val card = LinearLayout(app).apply {
        orientation = LinearLayout.VERTICAL
        background = round(Color.WHITE, 24)
        elevation = dp(16).toFloat()
      }
      val header = LinearLayout(app).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(dp(18), dp(12), dp(18), dp(12))
        background = GradientDrawable().apply {
          setColor(Color.parseColor("#0C2454"))
          val r = dp(24).toFloat()
          cornerRadii = floatArrayOf(r, r, r, r, 0f, 0f, 0f, 0f)
        }
      }
      val more = queue.size - 1
      val title = request.title.uppercase() + if (more > 0) "  +$more MORE" else ""
      header.addView(text(title, 13f, Color.parseColor("#FFFFFF"), true), LinearLayout.LayoutParams(0, -2, 1f))
      val timer = text("", 13f, Color.WHITE, true).apply {
        setPadding(dp(10), dp(3), dp(10), dp(3))
        background = round(Color.parseColor("#33FFFFFF"), 12)
      }
      header.addView(timer)
      card.addView(header)

      val body = LinearLayout(app).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(18), dp(14), dp(18), dp(16))
      }
      body.addView(text(request.amount, 34f, ink, true))
      body.addView(text(request.line1, 16f, ink, true, 2), row(6))
      body.addView(text(request.line2, 14f, muted, false, 3), row(6))

      fun button(label: String, filled: Boolean, onClick: (Button) -> Unit) = Button(app).apply {
        text = label
        isAllCaps = false
        textSize = 16f
        typeface = Typeface.DEFAULT_BOLD
        setPadding(dp(4), 0, dp(4), 0)
        setTextColor(Color.parseColor(if (filled) "#FFFFFF" else "#374151"))
        background =
            if (filled) round(Color.parseColor("#1D4ED8"), 16)
            else round(Color.WHITE, 16, Color.parseColor("#D1D5DB"))
        stateListAnimator = null
        setOnClickListener { onClick(this) }
      }
      fun cell(weight: Float, isLast: Boolean = false) =
          LinearLayout.LayoutParams(0, dp(54), weight).apply { if (!isLast) rightMargin = dp(8) }
      val buttons = LinearLayout(app).apply { orientation = LinearLayout.HORIZONTAL }
      val mute = button("Mute", false) {
        RequestRinger.stop()
        it.text = "Muted"
      }
      buttons.addView(mute, cell(1f))
      buttons.addView(button("View", false) {
        if (!isStale(request)) {
          runCatching { app.startActivity(RequestAlerts.openApp(app)) }
          RequestAlerts.dismiss(app)
        }
      }, cell(1f))
      buttons.addView(button("Accept", true) { accept(app, request) }, cell(1.4f, true))
      body.addView(buttons, row(14))
      card.addView(body)

      val wrap = FrameLayout(app).apply {
        setPadding(dp(12), 0, dp(12), 0)
        addView(card)
      }
      val type =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
          else @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE
      val params = WindowManager.LayoutParams(
          -1, -2, type,
          WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
          PixelFormat.TRANSLUCENT)
      params.gravity = Gravity.TOP
      params.y = dp(40)
      app.getSystemService(WindowManager::class.java).addView(wrap, params)
      view = wrap

      val tick = object : Runnable {
        override fun run() {
          val now = System.currentTimeMillis()
          if (now >= head.endAt) {
            render(app)
            if (queue.isEmpty()) RequestAlerts.quietIfIdle()
            return
          }
          timer.text = "${(head.endAt - now + 999) / 1000}s"
          main.postDelayed(this, 500)
        }
      }
      countdown = tick
      tick.run()
    }.onFailure { removeView(app) }.isSuccess
  }

  private fun isStale(request: Request) =
      System.currentTimeMillis() - changedAt < 700 || !queue.containsKey(request.key)

  /** Takes this card out of the line, and the ring with it when it was the last. */
  private fun skip(app: Context, request: Request) {
    if (!isStale(request)) RequestAlerts.close(app, request.key)
  }

  /** Opens the app, which sends the answer to the server. A test card only closes. */
  private fun accept(app: Context, request: Request) {
    if (isStale(request)) return
    if (request.acceptPath.isEmpty()) return skip(app, request)
    RequestAlerts.keepAccept(app, request)
    runCatching { app.startActivity(RequestAlerts.openApp(app)) }
    RequestAlerts.dismiss(app)
  }
}
