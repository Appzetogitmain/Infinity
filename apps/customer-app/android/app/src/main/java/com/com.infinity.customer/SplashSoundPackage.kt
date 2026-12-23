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

  override fun getName(): String = "SplashSound"

  @ReactMethod
  fun play() {
    try {
      val audio = context.getSystemService(AudioManager::class.java)
      if (audio.ringerMode != AudioManager.RINGER_MODE_NORMAL) return
      val attributes =
          AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
              .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
              .build()
      MediaPlayer.create(context, R.raw.splash, attributes, audio.generateAudioSessionId())?.apply {
        setOnCompletionListener { it.release() }
        start()
      }
    } catch (_: RuntimeException) {
      // The sound is optional. It must never stop the app from opening.
    }
  }
}

class SplashSoundPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(SplashSoundModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
