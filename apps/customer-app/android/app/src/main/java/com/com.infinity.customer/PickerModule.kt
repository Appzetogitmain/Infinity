package com.infinity.customer

import android.Manifest
import android.app.Activity
import android.app.DatePickerDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.core.content.FileProvider
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import java.io.File
import java.util.Locale
import kotlin.concurrent.thread

/**
 * Opens the phone's own camera, gallery and calendar. The app only gets what the user picks there,
 * so it needs no permission, except for the camera (see askForCamera).
 */
class PickerModule(context: ReactApplicationContext) :
  NativePickerSpec(context), ActivityEventListener {
  private var waiting: Promise? = null
  private val folder = File(context.filesDir, "photos")
  private val shot = File(context.cacheDir, "camera/photo.jpg") // where the camera writes to

  init {
    context.addActivityEventListener(this)
  }

  override fun photo(camera: Boolean, promise: Promise) {
    UiThreadUtil.runOnUiThread { if (camera) askForCamera(promise) else open(false, promise) }
  }

  /** The calls of Healthcare declare the camera permission, and then Android opens the camera only after it is granted. */
  private fun askForCamera(promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    when {
      reactApplicationContext.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED -> open(true, promise)
      activity is PermissionAwareActivity ->
        activity.requestPermissions(arrayOf(Manifest.permission.CAMERA), CAMERA) { _, _, results ->
          if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) open(true, promise) else promise.resolve("")
          true
        }
      else -> promise.resolve("")
    }
  }

  private fun shotAddress(): Uri {
    val context = reactApplicationContext
    return FileProvider.getUriForFile(context, "${context.packageName}.camera", shot)
  }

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
      val request = if (camera) CAMERA else GALLERY
      if (!reactApplicationContext.startActivityForResult(intent, request, null)) {
        waiting = null
        promise.resolve("")
      }
    } catch (e: RuntimeException) { // the phone has no such app
      waiting = null
      promise.reject("no_app", e)
    }
  }

  override fun onActivityResult(
    activity: Activity,
    requestCode: Int,
    resultCode: Int,
    data: Intent?,
  ) {
    if (requestCode != CAMERA && requestCode != GALLERY) return
    val promise = waiting ?: return
    waiting = null
    val photo = if (requestCode == CAMERA) shotAddress() else data?.data
    if (resultCode != Activity.RESULT_OK || photo == null) return promise.resolve("")
    thread { // the gallery may first have to download it
      try {
        folder.mkdirs()
        val copy = File(folder, "${System.currentTimeMillis()}")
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
    val files = reactApplicationContext.contentResolver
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

  override fun keep(photo: String, promise: Promise) {
    thread {
      folder.listFiles()?.filter { Uri.fromFile(it).toString() != photo }?.forEach { it.delete() }
      promise.resolve(null)
    }
  }

  override fun date(day: String, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val activity = reactApplicationContext.currentActivity
      if (activity == null) {
        promise.resolve("")
      } else {
        val (year, month, date) = day.split("-").map(String::toInt)
        var picked = ""
        val dialog =
          DatePickerDialog(
            activity,
            R.style.Dialog,
            { _, y, m, d -> picked = String.format(Locale.ROOT, "%04d-%02d-%02d", y, m + 1, d) },
            year,
            month - 1,
            date,
          )
        dialog.datePicker.maxDate = System.currentTimeMillis()
        dialog.setOnDismissListener { promise.resolve(picked) }
        dialog.show()
      }
    }
  }

  override fun onNewIntent(intent: Intent) = Unit

  private companion object {
    const val CAMERA = 7302
    const val GALLERY = 7303
    const val SIDE = 720 // pixels that the shorter side keeps at least
  }
}

class PickerPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext) =
    if (name == NativePickerSpec.NAME) PickerModule(reactContext) else null

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    val name = NativePickerSpec.NAME
    mapOf(name to ReactModuleInfo(name, PickerModule::class.java.name, false, false, false, true))
  }
}
