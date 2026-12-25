package com.infinity.customer

import android.os.Process
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import kotlin.concurrent.thread

/** Tells whether Google's map can be used. Without a key it stops the app when it opens. */
class GoogleMapModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName(): String = "GoogleMapKey"

  override fun getConstants(): Map<String, Any> = mapOf("hasKey" to BuildConfig.HAS_GOOGLE_MAP)

  /** Google only writes a refused key in the log of the app. An app may read its own log. */
  @ReactMethod
  fun isRefused(promise: Promise) {
    thread {
      val log = runCatching {
        ProcessBuilder("logcat", "-d", "--pid=${Process.myPid()}", "*:E")
            .redirectErrorStream(true)
            .start()
            .inputStream
            .bufferedReader()
            .use { it.readText() }
      }
      promise.resolve(log.getOrDefault("").contains("Authorization failure"))
    }
  }
}

class GoogleMapPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(GoogleMapModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
