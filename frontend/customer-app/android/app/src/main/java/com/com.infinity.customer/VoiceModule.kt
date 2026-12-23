package com.infinity.customer

import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

/** Opens the phone's own voice input, which records by itself. The app needs no mic permission. */
class VoiceModule(context: ReactApplicationContext) :
  NativeVoiceSpec(context), ActivityEventListener {
  private var waiting: Promise? = null

  init {
    context.addActivityEventListener(this)
  }

  override fun listen(prompt: String, promise: Promise) {
    UiThreadUtil.runOnUiThread { open(prompt, promise) }
  }

  private fun open(prompt: String, promise: Promise) {
    // A quick second tap must not open a second dialog.
    if (waiting != null) return promise.resolve(Arguments.createArray())
    waiting = promise
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
      .putExtra(
        RecognizerIntent.EXTRA_LANGUAGE_MODEL,
        RecognizerIntent.LANGUAGE_MODEL_WEB_SEARCH,
      )
      // Indian English also writes Hindi words in English letters, like the words in search.ts.
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
      .putExtra(RecognizerIntent.EXTRA_PROMPT, prompt)
    try {
      if (!reactApplicationContext.startActivityForResult(intent, REQUEST, null)) answer(emptyList())
    } catch (e: RuntimeException) { // the phone has no voice input, or does not allow it
      waiting = null
      promise.reject("no_voice_input", e)
    }
  }

  override fun onActivityResult(
    activity: Activity,
    requestCode: Int,
    resultCode: Int,
    data: Intent?,
  ) {
    if (requestCode != REQUEST) return
    answer(data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) ?: emptyList())
  }

  override fun onNewIntent(intent: Intent) = Unit

  private fun answer(heard: List<String>) {
    waiting?.resolve(Arguments.fromList(heard))
    waiting = null
  }

  private companion object {
    const val REQUEST = 7301
  }
}

class VoicePackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext) =
    if (name == NativeVoiceSpec.NAME) VoiceModule(reactContext) else null

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    val name = NativeVoiceSpec.NAME
    mapOf(name to ReactModuleInfo(name, VoiceModule::class.java.name, false, false, false, true))
  }
}
