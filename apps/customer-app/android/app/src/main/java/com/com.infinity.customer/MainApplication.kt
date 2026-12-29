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
    // The letters of Home Service & Repairs, under the names of its Doormeets screens.
    ReactFontManager.getInstance().addCustomFont(this, "Inter-Light", R.font.inter_light)
    ReactFontManager.getInstance().addCustomFont(this, "Inter-Regular", R.font.inter_regular)
    ReactFontManager.getInstance().addCustomFont(this, "Inter-Medium", R.font.inter_medium)
    ReactFontManager.getInstance().addCustomFont(this, "Inter-SemiBold", R.font.inter_semibold)
    ReactFontManager.getInstance().addCustomFont(this, "Inter-Bold", R.font.inter_bold)
    ReactFontManager.getInstance().addCustomFont(this, "Inter-ExtraBold", R.font.inter_extrabold)
    ReactFontManager.getInstance().addCustomFont(this, "Inter-Black", R.font.inter_black)
    ReactFontManager.getInstance().addCustomFont(this, "Outfit-Regular", R.font.outfit_regular)
    ReactFontManager.getInstance().addCustomFont(this, "Outfit-Medium", R.font.outfit_medium)
    ReactFontManager.getInstance().addCustomFont(this, "Outfit-SemiBold", R.font.outfit_semibold)
    ReactFontManager.getInstance().addCustomFont(this, "Outfit-Bold", R.font.outfit_bold)
    ReactFontManager.getInstance().addCustomFont(this, "Montserrat-Regular", R.font.montserrat_regular)
    ReactFontManager.getInstance().addCustomFont(this, "Montserrat-Medium", R.font.montserrat_medium)
    ReactFontManager.getInstance().addCustomFont(this, "Montserrat-SemiBold", R.font.montserrat_semibold)
    ReactFontManager.getInstance().addCustomFont(this, "Montserrat-Bold", R.font.montserrat_bold)
    loadReactNative(this)
  }
}
