package com.infinity.driver

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** "Stop ringing" on the request notification, or the notification swiped away. */
class RequestReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    RequestAlerts.dismiss(context)
  }
}
