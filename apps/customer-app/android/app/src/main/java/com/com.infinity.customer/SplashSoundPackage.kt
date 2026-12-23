package com.infinity.customer

import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import android.os.Handler
import android.os.Looper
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
 * SoundPool keeps the decoded sound in memory, so it starts in time with the animation.
 * The module holds the pool until the sound has ended; otherwise Android stops it early.
 */
class SplashSoundModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  private val main = Handler(Looper.getMainLooper())
  private var pool: SoundPool? = null
  private var soundId = 0
  private var loaded = false
  private var wanted = false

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
          if (loaded && wanted) start()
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
      wanted = true
      if (loaded) start()
    }
  }

  private fun start() {
    wanted = false
    val audio = context.getSystemService(AudioManager::class.java)
    if (audio.ringerMode == AudioManager.RINGER_MODE_NORMAL) {
      pool?.play(soundId, 1f, 1f, 1, 0, 1f)
    }
    main.postDelayed({ release() }, RELEASE_AFTER_MS)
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
