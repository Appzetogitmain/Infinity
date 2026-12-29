package com.infinity.vendor

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.MotionEvent
import android.widget.FrameLayout
import android.widget.TextView
import kotlin.math.max
import kotlin.math.min

/** Calls `onDone` only when the knob is pulled to the other end, like `Slide.tsx` in the app. Letting go earlier takes it back. */
@SuppressLint("ViewConstructor")
class SlideToAccept(context: Context, words: String, color: Int, private val onDone: () -> Unit) : FrameLayout(context) {
  private val density = resources.displayMetrics.density
  private val side = (48 * density).toInt()
  private val inset = (4 * density).toInt()
  private val label = TextView(context)
  private val knob = TextView(context)
  private var from = 0f
  private var isDone = false

  init {
    background = pill(color)
    label.apply {
      text = words
      textSize = 16f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setTextColor(Color.WHITE)
    }
    knob.apply {
      text = "\u00BB"
      textSize = 26f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      includeFontPadding = false
      setTextColor(color)
      background = pill(Color.WHITE)
    }
    addView(label, LayoutParams(-1, side + inset * 2).apply { leftMargin = side })
    addView(knob, LayoutParams(side, side).apply { setMargins(inset, inset, inset, inset) })
    contentDescription = words
    // A screen reader activates it with a double tap.
    isFocusable = true
    setOnClickListener { finish() }
  }

  private fun pill(fill: Int) = GradientDrawable().apply {
    setColor(fill)
    cornerRadius = side.toFloat()
  }

  override fun onInterceptTouchEvent(event: MotionEvent) = true

  /** A tap is not a slide, so touches never reach the click listener. */
  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    val way = (width - side - inset * 2).toFloat()
    if (isDone || way <= 0) return true
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> from = event.x
      MotionEvent.ACTION_MOVE -> {
        // Only a pull that began on the knob counts.
        if (from <= side + inset * 2) knob.translationX = max(0f, min(way, event.x - from))
        label.alpha = 1f - knob.translationX / way
      }
      MotionEvent.ACTION_UP -> if (knob.translationX >= way * ENOUGH) finish() else goBack()
      MotionEvent.ACTION_CANCEL -> goBack()
    }
    return true
  }

  private fun goBack() {
    knob.animate().translationX(0f).setDuration(180).start()
    label.animate().alpha(1f).setDuration(180).start()
  }

  private fun finish() {
    if (isDone) return
    isDone = true
    onDone()
  }

  private companion object {
    const val ENOUGH = 0.75f
  }
}
