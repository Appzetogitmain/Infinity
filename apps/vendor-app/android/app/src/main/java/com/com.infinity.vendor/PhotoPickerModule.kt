package com.infinity.vendor

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.core.content.FileProvider
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.uimanager.ViewManager
import java.io.File
import kotlin.concurrent.thread

/**
 * Opens the phone's own camera or gallery, as in the Customer app. The app only gets what the person picks there,
 * so it needs no permission, except for the camera (see askForCamera).
 */
class PhotoPickerModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context), ActivityEventListener {
  private var waiting: Promise? = null
  private val folder = File(context.cacheDir, "photos")
  private val shot = File(context.cacheDir, "camera/photo.jpg") // where the camera writes to

  init {
    context.addActivityEventListener(this)
  }

  override fun getName(): String = "PhotoPicker"

  /** Gives the address of a small copy of the photo, or "" when nothing was picked. */
  @ReactMethod
  fun photo(camera: Boolean, promise: Promise) {
    UiThreadUtil.runOnUiThread { if (camera) askForCamera(promise) else open(false, promise) }
  }

  /** The calls of Healthcare declare the camera permission, and then Android opens the camera only after it is granted. */
  private fun askForCamera(promise: Promise) {
    val activity = context.currentActivity
    when {
      context.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED -> open(true, promise)
      activity is PermissionAwareActivity ->
        activity.requestPermissions(arrayOf(Manifest.permission.CAMERA), CAMERA) { _, _, results ->
          if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) open(true, promise) else promise.resolve("")
          true
        }
      else -> promise.resolve("")
    }
  }

  private fun shotAddress(): Uri = FileProvider.getUriForFile(context, "${context.packageName}.camera", shot)

  private fun open(camera: Boolean, promise: Promise) {
    // A quick second tap must not open a second one.
    if (waiting != null) return promise.resolve("")
    waiting = promise
    try {
      val intent =
          if (camera) {
            shot.parentFile?.mkdirs()
            Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, shotAddress())
          } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*")
          } else {
            Intent(Intent.ACTION_GET_CONTENT).setType("image/*")
          }
      if (!context.startActivityForResult(intent, if (camera) CAMERA else GALLERY, null)) {
        waiting = null
        promise.resolve("")
      }
    } catch (e: RuntimeException) { // the phone has no such app
      waiting = null
      promise.reject("no_app", e)
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != CAMERA && requestCode != GALLERY) return
    val promise = waiting ?: return
    waiting = null
    val photo = if (requestCode == CAMERA) shotAddress() else data?.data
    if (resultCode != Activity.RESULT_OK || photo == null) return promise.resolve("")
    thread { // the gallery may first have to download it
      try {
        folder.mkdirs()
        // The ones before were sent already. One of today may still be on its way.
        folder.listFiles()?.filter { it.lastModified() < System.currentTimeMillis() - DAY }?.forEach { it.delete() }
        val copy = File(folder, "${System.currentTimeMillis()}.jpg")
        save(photo, copy)
        promise.resolve(Uri.fromFile(copy).toString())
      } catch (e: Exception) {
        promise.reject("no_photo", e)
      } finally {
        shot.delete()
      }
    }
  }

  /** Saves a photo upright and small: a few hundred kB instead of several MB. */
  private fun save(photo: Uri, copy: File) {
    val files = context.contentResolver
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) { // cannot turn it upright, so as it is
      files.openInputStream(photo)!!.use { from -> copy.outputStream().use { from.copyTo(it) } }
      return
    }
    val small =
        ImageDecoder.decodeBitmap(ImageDecoder.createSource(files, photo)) { decoder, info, _ ->
          decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
          decoder.setTargetSampleSize(maxOf(1, minOf(info.size.width, info.size.height) / SIDE))
        }
    copy.outputStream().use { small.compress(Bitmap.CompressFormat.JPEG, 85, it) }
  }

  override fun onNewIntent(intent: Intent) = Unit

  private companion object {
    const val CAMERA = 7302
    const val GALLERY = 7303
    const val SIDE = 1080 // pixels that the shorter side keeps at least, so a paper can be read
    const val DAY = 86_400_000L
  }
}

class PhotoPickerPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
      listOf(PhotoPickerModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
