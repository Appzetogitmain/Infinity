package com.infinity.driver

import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Handler
import android.os.Looper
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/**
 * Rings for a new ride or delivery request until it is stopped. The sound follows the ringer of
 * the phone: on silent or vibrate nothing plays.
 *
 * A sound chosen in the developer panel is downloaded once and kept. Without one, or when it
 * cannot be loaded, the built-in res/raw/order_chime.wav plays.
 */
class OrderSoundModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  private val main = Handler(Looper.getMainLooper())
  private var player: MediaPlayer? = null // only used on the main thread, as is `turn`
  private var turn = 0 // a download that ends after a stop or a newer ring is not played

  override fun getName(): String = "OrderSound"

  @ReactMethod
  fun play(url: String?) {
    main.post {
      silence()
      val audio = context.getSystemService(AudioManager::class.java)
      if (audio.ringerMode != AudioManager.RINGER_MODE_NORMAL) return@post
      if (url == null) {
        player = builtIn()
        return@post
      }
      val mine = turn
      thread {
        val file = fetch(url)
        main.post {
          if (mine != turn) return@post
          player = file?.let { start(Uri.fromFile(it)) }
          if (player == null) {
            file?.delete() // damaged: download it again next time
            player = builtIn()
          }
        }
      }
    }
  }

  @ReactMethod
  fun stop() {
    main.post { silence() }
  }

  private fun silence() {
    turn++
    player?.release()
    player = null
  }

  private fun builtIn() =
      start(Uri.parse("android.resource://${context.packageName}/${R.raw.order_chime}"))

  private fun start(uri: Uri): MediaPlayer? {
    val created = MediaPlayer()
    return try {
      created.apply {
        setAudioAttributes(
            AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build())
        setDataSource(context, uri)
        isLooping = true
        prepare() // a file on the phone, so this takes no time
        start()
      }
    } catch (_: Exception) {
      created.release()
      null
    }
  }

  /** The file of this sound, or null when it cannot be downloaded. Its address changes with its content. */
  private fun fetch(url: String): File? {
    val file = File(context.cacheDir, "order_sound_" + url.hashCode())
    if (file.length() > 0) return file
    var part: File? = null
    return try {
      val connection = URL(url).openConnection() as HttpURLConnection
      connection.connectTimeout = TIMEOUT_MS
      connection.readTimeout = TIMEOUT_MS
      try {
        if (connection.responseCode != HttpURLConnection.HTTP_OK) return null
        val download = File.createTempFile("order_sound", ".part", context.cacheDir)
        part = download
        connection.inputStream.use { input -> download.outputStream().use { input.copyTo(it) } }
        if (download.renameTo(file)) file else null
      } finally {
        connection.disconnect()
      }
    } catch (_: Exception) {
      null
    } finally {
      part?.delete() // already gone after a good download
    }
  }

  override fun invalidate() {
    main.post { silence() }
    super.invalidate()
  }

  private companion object {
    const val TIMEOUT_MS = 4000
  }
}

class OrderSoundPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(OrderSoundModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
