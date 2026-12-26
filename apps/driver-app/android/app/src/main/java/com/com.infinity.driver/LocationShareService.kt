package com.infinity.driver

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread
import org.json.JSONObject

/**
 * Sends where an online driver is while the app is not in front. Without it the position goes old
 * after 90 seconds and the server offers the driver nothing, so no card could ever show.
 */
class LocationShareService : Service(), LocationListener {
  private val handler = Handler(Looper.getMainLooper())
  private var latest: Location? = null
  private val send = object : Runnable {
    override fun run() {
      post()
      handler.postDelayed(this, EVERY_MS)
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val started = runCatching {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
      } else {
        startForeground(ID, notification())
      }
    }
    if (started.isFailure || prefs(this).getString("url", null) == null) {
      stopSelf()
      return START_NOT_STICKY
    }
    listen()
    handler.removeCallbacks(send)
    handler.post(send)
    return START_STICKY
  }

  private fun listen() {
    val manager = getSystemService(LocationManager::class.java)
    manager.removeUpdates(this)
    for (provider in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)) {
      try {
        manager.requestLocationUpdates(provider, 15_000L, 0f, this, Looper.getMainLooper())
        manager.getLastKnownLocation(provider)?.let { if (latest == null) latest = it }
      } catch (_: SecurityException) {
        stopSelf() // the location permission was taken back
      } catch (_: IllegalArgumentException) {
        // this phone has no such provider
      }
    }
  }

  override fun onLocationChanged(location: Location) {
    latest = location
  }

  // Older Android versions call these, and crash an app that leaves them out.
  override fun onProviderEnabled(provider: String) {}

  override fun onProviderDisabled(provider: String) {}

  @Deprecated("Deprecated in Java")
  override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}

  private fun post() {
    val location = latest ?: return
    val body = JSONObject()
        .put("isOnline", true)
        .put("location", JSONObject().put("latitude", location.latitude).put("longitude", location.longitude))
    synchronized(lock) {
      val saved = prefs(this)
      val url = saved.getString("url", null) ?: return
      val token = saved.getString("token", null) ?: return
      sending = thread { put(url, token, body.toString()) }
    }
  }

  private fun put(url: String, token: String, body: String) {
    runCatching {
      val connection = URL(url).openConnection() as HttpURLConnection
      connection.requestMethod = "PUT"
      connection.connectTimeout = 10_000
      connection.readTimeout = 10_000
      connection.doOutput = true
      connection.setRequestProperty("Content-Type", "application/json")
      connection.setRequestProperty("Authorization", "Bearer $token")
      connection.outputStream.use { it.write(body.toByteArray()) }
      val status = connection.responseCode
      connection.disconnect()
      // Signed out, blocked or no longer approved: nothing more to send.
      if (status == 401 || status == 403) handler.post { stop(this) }
    }
  }

  private fun notification(): Notification {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      getSystemService(NotificationManager::class.java)
          .createNotificationChannel(NotificationChannel(CHANNEL, "Online", NotificationManager.IMPORTANCE_LOW))
    }
    val open = PendingIntent.getActivity(
        this, 0, RequestAlerts.openApp(this), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    return NotificationCompat.Builder(this, CHANNEL)
        .setSmallIcon(R.drawable.ic_stat_request)
        .setContentTitle("You are online")
        .setContentText("Requests near you reach this phone. Open the app to go offline.")
        .setContentIntent(open)
        .setOngoing(true)
        .build()
  }

  override fun onDestroy() {
    handler.removeCallbacks(send)
    getSystemService(LocationManager::class.java).removeUpdates(this)
    super.onDestroy()
  }

  companion object {
    private const val ID = 4001
    private const val CHANNEL = "online"
    private const val EVERY_MS = 25_000L

    /** Nothing is sent after `stop`, except what `sending` already sends. */
    private val lock = Any()
    private var sending: Thread? = null

    private fun prefs(context: Context) = context.getSharedPreferences("online", Context.MODE_PRIVATE)

    fun start(context: Context, url: String, token: String) {
      // Android refuses the service without it, and closes an app whose service it refused.
      val isAllowed = context.checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
      if (!isAllowed) return
      prefs(context).edit().putString("url", url).putString("token", token).apply()
      val intent = Intent(context, LocationShareService::class.java)
      runCatching {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
        else context.startService(intent)
      }
    }

    /** Gives the thread of the last position, which may still be on its way. */
    fun stop(context: Context): Thread? = synchronized(lock) {
      prefs(context).edit().clear().apply()
      context.stopService(Intent(context, LocationShareService::class.java))
      sending
    }
  }
}
