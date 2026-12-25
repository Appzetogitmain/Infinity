package com.infinity.vendor

import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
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
 * Plays the sound of a new order over and over until it is stopped, as a ringtone: the phone's ring
 * volume applies, and a phone on silent or vibrate stays quiet.
 *
 * The sound chosen in the developer panel is downloaded once and kept in the app's cache. Without one,
 * or when it cannot be loaded in time, the sound that comes with the app (res/raw/order_chime) rings.
 */
class OrderSoundModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  private val main = Handler(Looper.getMainLooper())
  private var player: MediaPlayer? = null

  /** Grows with every play and stop, so a late download never starts a sound nobody waits for. */
  private var turn = 0

  override fun getName(): String = "OrderSound"

  @ReactMethod
  fun play(url: String?) {
    main.post {
      release()
      val mine = ++turn
      if (url == null) {
        start(mine, null)
        return@post
      }
      val kept = File(context.cacheDir, "order-sound-${url.hashCode()}")
      if (kept.exists()) {
        start(mine, kept)
        return@post
      }
      // A slow network must not leave the order unheard.
      main.postDelayed({ start(mine, null) }, WAIT_MS)
      thread {
        val loaded = download(url, kept)
        main.post { start(mine, if (loaded) kept else null) }
      }
    }
  }

  @ReactMethod
  fun stop() {
    main.post {
      turn++
      release()
    }
  }

  /** Main thread only. Does nothing when this ring was stopped, or already plays. */
  private fun start(mine: Int, file: File?) {
    if (mine != turn || player != null) return
    val audio = context.getSystemService(AudioManager::class.java)
    if (audio.ringerMode != AudioManager.RINGER_MODE_NORMAL) return
    if (file != null) {
      player = open { setDataSource(file.path) }
      if (player != null) return
      file.delete() // not a sound the phone can play: it is downloaded again next time
    }
    player = open {
      context.resources.openRawResourceFd(R.raw.order_chime).use {
        setDataSource(it.fileDescriptor, it.startOffset, it.length)
      }
    }
  }

  private fun open(source: MediaPlayer.() -> Unit): MediaPlayer? {
    val created = MediaPlayer()
    return try {
      created.setAudioAttributes(
          AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
              .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
              .build()
      )
      created.source()
      created.isLooping = true
      created.prepare()
      created.start()
      created
    } catch (_: Exception) {
      // The sound is extra: the vibration and the alert on screen still work.
      created.release()
      null
    }
  }

  private fun download(url: String, target: File): Boolean {
    var part: File? = null
    return try {
      val connection = URL(url).openConnection() as HttpURLConnection
      connection.connectTimeout = WAIT_MS.toInt()
      connection.readTimeout = WAIT_MS.toInt()
      try {
        if (connection.responseCode != HttpURLConnection.HTTP_OK) return false
        // Written aside first, so a broken download is never taken for the sound.
        val written = File.createTempFile("order-sound", ".part", context.cacheDir)
        part = written
        connection.inputStream.use { input -> written.outputStream().use { input.copyTo(it) } }
        written.renameTo(target)
      } finally {
        connection.disconnect()
      }
    } catch (_: Exception) {
      false
    } finally {
      part?.delete()
    }
  }

  private fun release() {
    player?.release()
    player = null
  }

  override fun invalidate() {
    stop()
    super.invalidate()
  }

  private companion object {
    const val WAIT_MS = 4000L
  }
}

class OrderSoundPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(OrderSoundModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
