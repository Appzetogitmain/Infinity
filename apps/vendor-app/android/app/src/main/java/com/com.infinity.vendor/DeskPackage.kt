package com.infinity.vendor

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.uimanager.ViewManager
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import java.io.File
import kotlin.concurrent.thread

/**
 * Reads a QR code and picks a photo. Both open a page of Google or of the phone itself, and the app only gets the
 * result, so it needs no permission for the camera or the photos.
 */
class DeskModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context), ActivityEventListener {

  private var waiting: Promise? = null

  init {
    context.addActivityEventListener(this)
  }

  override fun getName(): String = "Desk"

  /** Gives the text of the QR code, or "" when the person closed the scanner. */
  @ReactMethod
  fun scan(promise: Promise) {
    val activity = context.currentActivity ?: return promise.resolve("")
    val options = GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).enableAutoZoom().build()
    GmsBarcodeScanning.getClient(activity, options)
        .startScan()
        .addOnSuccessListener { promise.resolve(it.rawValue ?: "") }
        .addOnCanceledListener { promise.resolve("") }
        .addOnFailureListener { promise.reject("no_scanner", it) }
  }

  /** Gives the address of a small copy of the photo, or "" when none was picked. */
  @ReactMethod
  fun pickPhoto(promise: Promise) {
    UiThreadUtil.runOnUiThread {
      // A quick second tap must not open a second one.
      if (waiting != null) {
        promise.resolve("")
      } else {
        waiting = promise
        val intent =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*")
            else Intent(Intent.ACTION_GET_CONTENT).setType("image/*")
        try {
          if (!context.startActivityForResult(intent, PHOTO, null)) {
            waiting = null
            promise.resolve("")
          }
        } catch (e: RuntimeException) { // the phone has no such app
          waiting = null
          promise.reject("no_app", e)
        }
      }
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != PHOTO) return
    val promise = waiting ?: return
    waiting = null
    val photo = data?.data
    if (resultCode != Activity.RESULT_OK || photo == null) return promise.resolve("")
    thread { // the gallery may first have to download it
      try {
        val copy = File(context.cacheDir, "upload.jpg")
        save(photo, copy)
        promise.resolve(Uri.fromFile(copy).toString())
      } catch (e: Exception) {
        promise.reject("no_photo", e)
      }
    }
  }

  /** Always a JPEG, upright and small: a few hundred kB instead of several MB. */
  private fun save(photo: Uri, copy: File) {
    val files = context.contentResolver
    val small =
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
          @Suppress("DEPRECATION") MediaStore.Images.Media.getBitmap(files, photo)
        } else {
          ImageDecoder.decodeBitmap(ImageDecoder.createSource(files, photo)) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            decoder.setTargetSampleSize(maxOf(1, minOf(info.size.width, info.size.height) / SIDE))
          }
        }
    copy.outputStream().use { small.compress(Bitmap.CompressFormat.JPEG, 85, it) }
  }

  override fun onNewIntent(intent: Intent) = Unit

  private companion object {
    const val PHOTO = 7304
    const val SIDE = 900 // pixels that the shorter side keeps at least
  }
}

class DeskPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(DeskModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
