package com.infinity.customer

import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

/**
 * Plays the splash sound as a system sound: it stays quiet when the phone is on silent or
 * vibrate, and it never pauses the user's music.
 *
 * SoundPool keeps the sound in memory, so it starts in time with the animation. The file is an
 * uncompressed WAV on purpose: decoding a compressed one took about half a second.
 * The module holds the pool until the sound has ended; otherwise Android stops it early.
 */
class SplashSoundModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  private val main = Handler(Looper.getMainLooper())
  private var pool: SoundPool? = null
  private var soundId = 0
  private var loaded = false
  private var requestedAt = 0L

  init {
    // The sound is optional. A failure here must never stop the app from opening.
    try {
      val attributes =
          AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
              .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
              .build()
      val created = SoundPool.Builder().setMaxStreams(1).setAudioAttributes(attributes).build()
      pool = created
      created.setOnLoadCompleteListener { _, _, status ->
        main.post {
          loaded = status == 0
          // Slightly late is fine. Later than that, silence is better than sound out of sync.
          if (requestedAt > 0 && SystemClock.uptimeMillis() - requestedAt < MAX_LATE_MS) start()
        }
      }
      soundId = created.load(context, R.raw.splash, 1)
    } catch (_: RuntimeException) {
      release()
    }
  }

  override fun getName(): String = "SplashSound"

  @ReactMethod
  fun play() {
    main.post {
      requestedAt = SystemClock.uptimeMillis()
      if (loaded) start()
      main.postDelayed({ release() }, RELEASE_AFTER_MS)
    }
  }

  private fun start() {
    if (!loaded) return
    val audio = context.getSystemService(AudioManager::class.java)
    if (audio.ringerMode == AudioManager.RINGER_MODE_NORMAL) {
      pool?.play(soundId, 1f, 1f, 1, 0, 1f)
    }
  }

  private fun release() {
    pool?.release()
    pool = null
  }

  override fun invalidate() {
    main.post { release() }
    super.invalidate()
  }

  private companion object {
    const val MAX_LATE_MS = 80L
    const val RELEASE_AFTER_MS = 5000L // the sound is 3.8 seconds long
  }
}

class SplashSoundPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(SplashSoundModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
