package com.infinity.vendor

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/** Receives the server's pushes, also while the app is closed: they carry data only. */
class RequestMessagingService : FirebaseMessagingService() {
  override fun onMessageReceived(message: RemoteMessage) {
    when (message.data["type"]) {
      "request" -> Request.from(message.data)?.let { RequestAlerts.show(this, it) }
      "closed" -> message.data["key"]?.let { RequestAlerts.close(this, it) }
    }
  }
}
