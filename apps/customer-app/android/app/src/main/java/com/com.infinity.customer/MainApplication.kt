package com.infinity.customer

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.common.assets.ReactFontManager
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          add(LocationPackage())
          add(NoticesPackage())
          add(PickerPackage())
          add(VoicePackage())
          add(GoogleMapPackage())
          add(SplashSoundPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    NoticesService.makeChannel(this)
    // The letters of Grocery: "Figtree" with all its weights.
    ReactFontManager.getInstance().addCustomFont(this, "Figtree", R.font.figtree)
    loadReactNative(this)
  }
}
