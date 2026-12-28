package com.infinity.customer

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/** Notifications of the server. While the app is closed Android draws them by itself, on the same channel. */
class NoticesService : FirebaseMessagingService() {
  /** Called only while the app is open. */
  override fun onMessageReceived(message: RemoteMessage) {
    val notice = message.notification ?: return
    val open = Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val shown =
      NotificationCompat.Builder(this, CHANNEL)
        .setSmallIcon(R.drawable.ic_notice)
        .setContentTitle(notice.title)
        .setContentText(notice.body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(notice.body))
        .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE))
        .setAutoCancel(true)
        .build()
    // The same key takes the place of the older one. Without the permission Android shows nothing.
    getSystemService(NotificationManager::class.java).notify(message.data["key"], 0, shown)
  }

  companion object {
    const val CHANNEL = "news" // also in AndroidManifest.xml

    fun makeChannel(context: Context) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
      val channel = NotificationChannel(CHANNEL, "Bookings and orders", NotificationManager.IMPORTANCE_HIGH)
      context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }
  }
}

class NoticesModule(context: ReactApplicationContext) : NativeNoticesSpec(context) {
  override fun token(promise: Promise) {
    if (FirebaseApp.getApps(reactApplicationContext).isEmpty()) return promise.resolve("")
    FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
      promise.resolve(if (task.isSuccessful) task.result else "")
    }
  }
}

class NoticesPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext) =
    if (name == NativeNoticesSpec.NAME) NoticesModule(reactContext) else null

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    val name = NativeNoticesSpec.NAME
    mapOf(name to ReactModuleInfo(name, NoticesModule::class.java.name, false, false, false, true))
  }
}
