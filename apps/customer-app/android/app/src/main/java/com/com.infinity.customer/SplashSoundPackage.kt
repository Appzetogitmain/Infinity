package com.infinity.customer

import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

/**
 * Plays the splash sound as a system sound: it stays quiet when the phone is on silent or
 * vibrate, and it never pauses the user's music.
 */
class SplashSoundModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  // Loaded as soon as the app's code starts, so play() is in time with the animation.
  private var player: MediaPlayer? =
      try {
        val attributes =
            AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
        MediaPlayer.create(
            context, R.raw.splash, attributes, AudioManager.AUDIO_SESSION_ID_GENERATE)
      } catch (_: RuntimeException) {
        null // The sound is optional. It must never stop the app from opening.
      }

  override fun getName(): String = "SplashSound"

  @ReactMethod
  fun play() {
    val ready = player ?: return
    player = null
    try {
      val audio = context.getSystemService(AudioManager::class.java)
      if (audio.ringerMode == AudioManager.RINGER_MODE_NORMAL) {
        ready.setOnCompletionListener { it.release() }
        ready.start()
      } else {
        ready.release()
      }
    } catch (_: RuntimeException) {
      ready.release()
    }
  }

  override fun invalidate() {
    player?.release()
    player = null
    super.invalidate()
  }
}

class SplashSoundPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(SplashSoundModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
