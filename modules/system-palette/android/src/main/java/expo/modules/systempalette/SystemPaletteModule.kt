package expo.modules.systempalette

import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Android supplies tonal resources. No wallpaper access or storage permissions.
class SystemPaletteModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SystemPalette")
    Function("read") {
      val context = appContext.reactContext ?: return@Function null
      if (Build.VERSION.SDK_INT < 31) return@Function null
      fun hex(id: Int) = "#%06X".format(context.getColor(id) and 0xFFFFFF)
      listOf(
        android.R.color.system_accent1_100, android.R.color.system_accent1_200,
        android.R.color.system_accent1_600, android.R.color.system_accent1_700,
        android.R.color.system_accent1_800, android.R.color.system_accent1_900,
        android.R.color.system_accent2_100, android.R.color.system_accent2_200,
        android.R.color.system_accent2_600, android.R.color.system_accent2_700,
        android.R.color.system_accent2_800, android.R.color.system_accent2_900,
        android.R.color.system_accent3_100, android.R.color.system_accent3_200,
        android.R.color.system_accent3_600, android.R.color.system_accent3_700,
        android.R.color.system_accent3_800, android.R.color.system_accent3_900
      ).map { hex(it) }
    }
  }
}
