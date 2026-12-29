package com.infinity.vendor

import android.app.KeyguardManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import org.json.JSONObject

/** A new order as the server pushed it (backend/src/core/notifications/push.ts). */
data class Request(
    val key: String,
    val title: String,
    val amount: String,
    val line1: String,
    val line2: String,
    val acceptPath: String,
    val acceptBody: String,
    val lastsMs: Long,
) {
  companion object {
    fun from(data: Map<String, String>): Request? {
      val key = data["key"] ?: return null
      val seconds = (data["seconds"]?.toLongOrNull() ?: 60L).coerceIn(10L, 180L)
      return Request(
          key,
          data["title"].orEmpty(),
          data["amount"].orEmpty(),
          data["line1"].orEmpty(),
          data["line2"].orEmpty(),
          data["acceptPath"].orEmpty(),
          data["acceptBody"] ?: "{}",
          seconds * 1000)
    }
  }
}

/**
 * A new request handled on the phone itself, so it works while the app is closed. The phone rings and:
 *   the app is on screen                              -> nothing here, the app shows and rings it
 *   unlocked and "Display over other apps" allowed    -> the floating card (RequestOverlay)
 *   otherwise                                         -> a notification
 */
object RequestAlerts {
  private const val CHANNEL = "requests_v1"
  private const val ACCEPT_LASTS_MS = 120_000L

  /** True while the app's screen is in front (MainActivity says so). */
  @Volatile var appVisible = false
  private val notified = HashMap<String, Long>() // key -> when its notification runs out

  private fun prefs(context: Context) = context.getSharedPreferences("request_card", Context.MODE_PRIVATE)

  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

  private fun idOf(key: String) = 4100 + (key.hashCode() and 0x7fffffff) % 100_000

  fun setSignedIn(context: Context, on: Boolean) {
    prefs(context).edit().putBoolean("signed_in", on).apply()
    if (!on) {
      prefs(context).edit().remove("accept").remove("reject").apply()
      dismiss(context)
    }
  }

  /** What "Accept" on the card asks the app to do. Only the card writes this, never another app. */
  fun keepAccept(context: Context, request: Request) {
    val accept = JSONObject()
        .put("path", request.acceptPath)
        .put("body", request.acceptBody)
        .put("at", System.currentTimeMillis())
    prefs(context).edit().putString("accept", accept.toString()).commit()
  }

  /** "Reject" on the card: the app opens and asks for the reason, which the customer sees. */
  fun keepReject(context: Context, request: Request) {
    prefs(context).edit().putString("reject", request.key).putLong("reject_at", System.currentTimeMillis()).commit()
  }

  /** The id of the order to reject, handed over once. */
  fun takeReject(context: Context): String? {
    val key = prefs(context).getString("reject", null) ?: return null
    val at = prefs(context).getLong("reject_at", 0L)
    prefs(context).edit().remove("reject").remove("reject_at").apply()
    return if (System.currentTimeMillis() - at < ACCEPT_LASTS_MS) key else null
  }

  /** Handed over once. An old one is dropped: nobody expects it to be accepted minutes later. */
  fun takeAccept(context: Context): String? {
    val saved = prefs(context).getString("accept", null) ?: return null
    prefs(context).edit().remove("accept").apply()
    val at = runCatching { JSONObject(saved).getLong("at") }.getOrDefault(0L)
    return if (System.currentTimeMillis() - at < ACCEPT_LASTS_MS) saved else null
  }

  fun show(context: Context, request: Request, isTest: Boolean = false) {
    val app = context.applicationContext
    if (!isTest && (appVisible || !prefs(app).getBoolean("signed_in", false))) return
    wakeScreen(app)
    RequestRinger.start(app, request.lastsMs)
    val isLocked = app.getSystemService(KeyguardManager::class.java).isKeyguardLocked
    if (!isLocked && RequestOverlay.canShow(app)) {
      RequestOverlay.show(app, request) { notify(app, request) }
    } else {
      notify(app, request)
    }
  }

  private fun notify(app: Context, request: Request) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager(app).getNotificationChannel(CHANNEL) == null) {
      val channel = NotificationChannel(CHANNEL, "New requests", NotificationManager.IMPORTANCE_HIGH)
      channel.setSound(null, null) // the app rings itself, again and again
      channel.enableVibration(false)
      channel.lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
      manager(app).createNotificationChannel(channel)
    }
    val id = idOf(request.key)
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val open = PendingIntent.getActivity(app, id, openApp(app), flags)
    val stop = PendingIntent.getBroadcast(app, id, Intent(app, RequestReceiver::class.java), flags)
    val notification = NotificationCompat.Builder(app, CHANNEL)
        .setSmallIcon(R.drawable.ic_stat_request)
        .setContentTitle("${request.title} · ${request.amount}")
        .setContentText(request.line1)
        .setStyle(NotificationCompat.BigTextStyle().bigText("${request.line1}\n${request.line2}"))
        .setPriority(NotificationCompat.PRIORITY_MAX)
        .setCategory(NotificationCompat.CATEGORY_CALL)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setAutoCancel(true)
        .setTimeoutAfter(request.lastsMs)
        .setContentIntent(open)
        .setFullScreenIntent(open, true)
        .setDeleteIntent(stop)
        .addAction(0, "Stop ringing", stop)
        .build()
    synchronized(notified) { notified[request.key] = System.currentTimeMillis() + request.lastsMs }
    runCatching { manager(app).notify(id, notification) } // refused without the notification permission
  }

  fun openApp(app: Context): Intent =
      Intent(app, MainActivity::class.java)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)

  /** Taken or cancelled. The ring stops only when no other request waits. */
  fun close(context: Context, key: String) {
    val app = context.applicationContext
    synchronized(notified) { notified.remove(key) }
    manager(app).cancel(idOf(key))
    RequestOverlay.remove(app, key) { empty -> if (empty) quietIfIdle() }
  }

  fun quietIfIdle() {
    val now = System.currentTimeMillis()
    val isWaiting = synchronized(notified) {
      notified.values.removeAll { it <= now }
      notified.isNotEmpty()
    }
    if (!isWaiting) RequestRinger.stop()
  }

  /** Stops the ring and takes every card and request notification away. */
  fun dismiss(context: Context) {
    val app = context.applicationContext
    RequestRinger.stop()
    RequestOverlay.hide()
    synchronized(notified) {
      notified.keys.forEach { manager(app).cancel(idOf(it)) }
      notified.clear()
    }
  }

  @Suppress("DEPRECATION")
  private fun wakeScreen(app: Context) {
    runCatching {
      app.getSystemService(PowerManager::class.java)
          .newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP, "infinity:request")
          .acquire(10_000)
    }
  }
}
