package com.infinity.vendor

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
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.ViewManager
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.concurrent.thread
import org.json.JSONArray
import org.json.JSONObject

/**
 * Sends the way of a dog walk to the server, also while the screen is off. It runs only from the start to the
 * end of a walk, with a notification that says so. Places that could not be sent wait for the next try.
 */
class WalkTrackService : Service(), LocationListener {
  private val handler = Handler(Looper.getMainLooper())
  /** By the address of each walk: two homes that both said yes can share one. Main thread only. */
  private val waiting = mutableMapOf<String, ArrayDeque<JSONObject>>()
  private val sending = mutableSetOf<String>()
  private var lastGps = 0L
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
    if (started.isFailure || urls(this).isEmpty()) {
      stopSelf()
      return START_NOT_STICKY
    }
    listen()
    handler.removeCallbacks(send)
    handler.postDelayed(send, 2_000L)
    return START_STICKY
  }

  private fun listen() {
    val manager = getSystemService(LocationManager::class.java)
    manager.removeUpdates(this)
    for (provider in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)) {
      try {
        manager.requestLocationUpdates(provider, 5_000L, 0f, this, Looper.getMainLooper())
      } catch (_: SecurityException) {
        stopSelf() // the location permission was taken back
      } catch (_: IllegalArgumentException) {
        // this phone has no such provider
      }
    }
  }

  override fun onLocationChanged(location: Location) {
    val now = System.currentTimeMillis()
    // The network guesses. It only fills in while there is no GPS.
    if (location.provider == LocationManager.GPS_PROVIDER) lastGps = now else if (now - lastGps < 30_000L) return
    if (location.hasAccuracy() && location.accuracy > 100f) return
    val point = JSONObject()
        .put("at", time(now))
        .put("location", JSONObject().put("latitude", location.latitude).put("longitude", location.longitude))
    for (url in urls(this)) {
      val points = waiting.getOrPut(url) { ArrayDeque() }
      if (points.size >= MOST_WAITING) points.removeFirst()
      points.addLast(point)
    }
  }

  private fun time(at: Long): String =
      SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.ROOT).apply { timeZone = TimeZone.getTimeZone("UTC") }.format(Date(at))

  // Older Android versions call these, and crash an app that leaves them out.
  override fun onProviderEnabled(provider: String) {}

  override fun onProviderDisabled(provider: String) {}

  @Deprecated("Deprecated in Java")
  override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}

  private fun post() {
    val token = prefs(this).getString("token", null) ?: return
    for (url in urls(this)) {
      val points = waiting[url]
      if (points.isNullOrEmpty() || !sending.add(url)) continue
      val some = points.take(MOST_AT_ONCE)
      thread {
        val status = put(url, token, JSONObject().put("points", JSONArray(some)).toString())
        handler.post {
          sending.remove(url)
          when (status) {
            200, 422 -> repeat(some.size) { points.removeFirstOrNull() }
            // Signed out, or this walk has ended: nothing more to send for it.
            401, 403, 404, 409 -> forget(url)
          }
        }
      }
    }
  }

  private fun forget(url: String) {
    waiting.remove(url)
    val left = urls(this) - url
    if (left.isEmpty()) stop(this) else prefs(this).edit().putStringSet("urls", left).apply()
  }

  /** The status of the answer, or 0 without a connection. */
  private fun put(url: String, token: String, body: String): Int =
      runCatching {
        val connection = URL(url).openConnection() as HttpURLConnection
        connection.requestMethod = "POST"
        connection.connectTimeout = 10_000
        connection.readTimeout = 10_000
        connection.doOutput = true
        connection.setRequestProperty("Content-Type", "application/json")
        connection.setRequestProperty("Authorization", "Bearer $token")
        connection.outputStream.use { it.write(body.toByteArray()) }
        connection.responseCode.also { connection.disconnect() }
      }.getOrDefault(0)

  private fun notification(): Notification {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      getSystemService(NotificationManager::class.java)
          .createNotificationChannel(NotificationChannel(CHANNEL, "Dog walk", NotificationManager.IMPORTANCE_LOW))
    }
    val open = PendingIntent.getActivity(
        this, 0, RequestAlerts.openApp(this), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    return NotificationCompat.Builder(this, CHANNEL)
        .setSmallIcon(R.drawable.ic_stat_request)
        .setContentTitle("A walk or trip is going on")
        .setContentText("The owner sees where you are until you give the dog back.")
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
    private const val ID = 4002
    private const val CHANNEL = "walk"
    private const val EVERY_MS = 10_000L
    /** Some hours of places, for a walk without a network. */
    private const val MOST_WAITING = 3_000
    /** The most the server takes in one request. */
    private const val MOST_AT_ONCE = 200

    private fun prefs(context: Context) = context.getSharedPreferences("walk", Context.MODE_PRIVATE)

    private fun urls(context: Context): Set<String> = prefs(context).getStringSet("urls", null).orEmpty().toSet()

    fun start(context: Context, urls: Set<String>, token: String) {
      // Android refuses the service without it, and closes an app whose service it refused.
      val isAllowed = context.checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
      if (!isAllowed) return
      prefs(context).edit().putStringSet("urls", urls).putString("token", token).apply()
      val intent = Intent(context, WalkTrackService::class.java)
      runCatching {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
        else context.startService(intent)
      }
    }

    fun stop(context: Context) {
      prefs(context).edit().clear().apply()
      context.stopService(Intent(context, WalkTrackService::class.java))
    }
  }
}

class WalkTrackModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName(): String = "WalkTrack"

  /** Each address takes the places of one walk. Calling it again replaces the walks that are followed. */
  @ReactMethod
  fun start(urls: ReadableArray, token: String) =
      WalkTrackService.start(context, urls.toArrayList().map { it.toString() }.toSet(), token)

  @ReactMethod fun stop() = WalkTrackService.stop(context)
}

class WalkTrackPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(WalkTrackModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
