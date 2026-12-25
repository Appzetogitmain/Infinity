package com.infinity.vendor

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.Build

/**
 * Rings for a request while the app is not in front, until it is answered or its time is up. It
 * follows the ringer of the phone, like the ring inside the app (OrderSoundPackage.kt), and plays
 * the sound the app last downloaded from the developer panel.
 */
object RequestRinger {
  private val main = Handler(Looper.getMainLooper())
  private val stopLater = Runnable { silence() }
  private var player: MediaPlayer? = null // only used on the main thread
  private var vibrator: Vibrator? = null

  fun start(context: Context, lastsMs: Long) {
    val app = context.applicationContext
    main.post {
      main.removeCallbacks(stopLater)
      main.postDelayed(stopLater, lastsMs)
      if (player != null || vibrator != null) return@post
      val ringer = app.getSystemService(AudioManager::class.java).ringerMode
      if (ringer == AudioManager.RINGER_MODE_SILENT) return@post
      vibrate(app)
      if (ringer != AudioManager.RINGER_MODE_NORMAL) return@post
      val chosen = app.cacheDir.listFiles { file -> file.name.startsWith("order_sound_") && file.length() > 0 }
          ?.maxByOrNull { it.lastModified() }
      player = chosen?.let { play(app, Uri.fromFile(it)) }
          ?: play(app, Uri.parse("android.resource://${app.packageName}/${R.raw.order_chime}"))
    }
  }

  fun stop() {
    main.post { silence() }
  }

  private fun silence() {
    main.removeCallbacks(stopLater)
    player?.release()
    player = null
    vibrator?.cancel()
    vibrator = null
  }

  private fun play(app: Context, uri: Uri): MediaPlayer? {
    val created = MediaPlayer()
    return runCatching {
      created.setAudioAttributes(
          AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
              .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
              .build())
      created.setDataSource(app, uri)
      created.isLooping = true
      created.prepare()
      created.start()
      created
    }.getOrElse {
      created.release()
      null
    }
  }

  @Suppress("DEPRECATION")
  private fun vibrate(app: Context) {
    val found = app.getSystemService(Vibrator::class.java) ?: return
    val pattern = longArrayOf(0, 800, 500, 800, 500)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      found.vibrate(VibrationEffect.createWaveform(pattern, 0))
    } else {
      found.vibrate(pattern, 0)
    }
    vibrator = found
  }
}
