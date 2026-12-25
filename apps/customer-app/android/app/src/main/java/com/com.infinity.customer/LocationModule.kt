package com.infinity.customer

import android.annotation.SuppressLint
import android.location.Geocoder
import android.location.Location
import android.location.LocationManager
import android.location.LocationRequest
import android.os.Build
import android.os.CancellationSignal
import androidx.core.location.LocationManagerCompat
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import java.util.Locale
import java.util.concurrent.Executors

/** Finds places with the location service and the place names of the phone, so no map key is needed. */
@Suppress("DEPRECATION") // The new Geocoder calls need Android 13, and these run in the background.
class LocationModule(context: ReactApplicationContext) : NativeLocationSpec(context) {
  // Looking up names waits for the internet, so it must not run on the main thread. The list of
  // nearby places asks for several at once.
  private val background = Executors.newFixedThreadPool(4)
  private val names = Geocoder(context, Locale("en", "IN"))

  override fun city(promise: Promise) =
    // The phone often knows its place already. That saves seconds, and a city does not change fast.
    locate(10 * 60 * 1000L, false, promise) {
      names.getFromLocation(it.latitude, it.longitude, 1)?.firstOrNull()?.run {
        locality ?: subAdminArea ?: adminArea
      }
    }

  override fun here(promise: Promise) =
    locate(15 * 1000L, true, promise) { point(it.latitude, it.longitude) }

  override fun address(latitude: Double, longitude: Double, promise: Promise) =
    background.execute {
      answer(promise) {
        names.getFromLocation(latitude, longitude, 1)?.firstOrNull()?.getAddressLine(0)
      }
    }

  override fun search(text: String, latitude: Double, longitude: Double, promise: Promise) =
    background.execute {
      answer(promise) {
        val near =
          names.getFromLocationName(
            text, 6, latitude - AROUND, longitude - AROUND, latitude + AROUND, longitude + AROUND,
          )
        val found = if (near.isNullOrEmpty()) names.getFromLocationName(text, 6) else near
        Arguments.createArray().apply {
          found?.filter { it.getAddressLine(0) != null }?.forEach {
            pushMap(point(it.latitude, it.longitude).apply { putString("line", it.getAddressLine(0)) })
          }
        }
      }
    }

  /** Answers with a place that is at most `maxAge` milliseconds old, `exact` enough to know the street. */
  @SuppressLint("MissingPermission") // The screens ask for it. Without it, this fails below.
  private fun locate(maxAge: Long, exact: Boolean, promise: Promise, result: (Location) -> Any?) {
    try {
      val manager = reactApplicationContext.getSystemService(LocationManager::class.java)
      val provider =
        if (
          Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
          manager.hasProvider(LocationManager.FUSED_PROVIDER)
        ) LocationManager.FUSED_PROVIDER else LocationManager.NETWORK_PROVIDER
      val last = manager.getLastKnownLocation(provider)
      val isGood = last != null && (!exact || last.accuracy <= STREET)
      if (last != null && isGood && System.currentTimeMillis() - last.time < maxAge) {
        return background.execute { answer(promise) { result(last) } }
      }
      val noCancel: CancellationSignal? = null
      val found = { now: Location? -> answer(promise) { (now ?: last)?.let(result) } }
      if (exact && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        // Without this Android saves battery and can be a few streets off.
        val request =
          LocationRequest.Builder(0).setQuality(LocationRequest.QUALITY_HIGH_ACCURACY).build()
        manager.getCurrentLocation(provider, request, noCancel, background, found)
      } else {
        LocationManagerCompat.getCurrentLocation(manager, provider, noCancel, background, found)
      }
    } catch (e: RuntimeException) { // no permission, or a phone without this provider
      promise.reject("no_location", e)
    }
  }

  private fun answer(promise: Promise, result: () -> Any?) {
    try {
      val found = result()
      if (found != null) promise.resolve(found) else promise.reject("not_found", "Nothing found")
    } catch (e: Exception) { // no internet
      promise.reject("not_found", e)
    }
  }

  private fun point(latitude: Double, longitude: Double): WritableMap =
    Arguments.createMap().apply {
      putDouble("latitude", latitude)
      putDouble("longitude", longitude)
    }

  override fun invalidate() {
    background.shutdown()
    super.invalidate()
  }

  private companion object {
    const val STREET = 30f // metres
    const val AROUND = 0.3 // degrees, about 30 km: a city and its surroundings
  }
}

class LocationPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext) =
    if (name == NativeLocationSpec.NAME) LocationModule(reactContext) else null

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    val name = NativeLocationSpec.NAME
    mapOf(name to ReactModuleInfo(name, LocationModule::class.java.name, false, false, false, true))
  }
}
