package com.infinity.driver

import android.content.Intent
import android.net.Uri
import android.provider.Settings
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import kotlin.concurrent.thread

/** What the app's JavaScript (src/requestCard.tsx) may ask of the card. */
class RequestCardModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  override fun getName(): String = "RequestCard"

  /** The Firebase address of this phone, or null in a build without google-services.json. */
  @ReactMethod
  fun getToken(promise: Promise) {
    if (FirebaseApp.getApps(context).isEmpty()) return promise.resolve(null)
    FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
      promise.resolve(if (task.isSuccessful) task.result else null)
    }
  }

  @ReactMethod
  fun canDrawOverlays(promise: Promise) {
    promise.resolve(RequestOverlay.canShow(context))
  }

  /** The "Display over other apps" switch, or as close to it as this Android lets an app go. */
  @ReactMethod
  fun openOverlaySettings() {
    val me = Uri.parse("package:${context.packageName}")
    for (action in listOf(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Settings.ACTION_APPLICATION_DETAILS_SETTINGS)) {
      val opened = runCatching {
        context.startActivity(Intent(action, me).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
      if (opened.isSuccess) return
    }
  }

  @ReactMethod
  fun setSignedIn(on: Boolean) {
    RequestAlerts.setSignedIn(context, on)
    if (!on) LocationShareService.stop(context)
  }

  @ReactMethod
  fun setMode(mode: String) = RequestAlerts.setMode(context, mode)

  @ReactMethod
  fun consume(promise: Promise) {
    promise.resolve(RequestAlerts.takeAccept(context))
  }

  /** A sample card, to see that the permission works. */
  @ReactMethod
  fun showTest() {
    val sample = Request("test", "New delivery", "₹470", "This is a test card", "Nothing is accepted or changed.", "", "{}", 20_000)
    RequestAlerts.show(context, sample, isTest = true)
  }

  /** While online: the position keeps going to the server also when the app is not in front. */
  @ReactMethod
  fun startSharing(url: String, token: String) {
    LocationShareService.start(context, url, token)
  }

  /** Answers when no position is on its way any more, so "offline" can be the last word. */
  @ReactMethod
  fun stopSharing(promise: Promise) {
    val last = LocationShareService.stop(context)
    thread {
      last?.join()
      promise.resolve(null)
    }
  }
}

class RequestCardPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(RequestCardModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
