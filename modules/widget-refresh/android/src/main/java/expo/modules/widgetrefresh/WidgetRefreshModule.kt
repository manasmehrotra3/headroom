package expo.modules.widgetrefresh

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Lets the app redraw all of its home and lock screen widgets straight away.
 *
 * Android only refreshes widgets on its own schedule (half an hour at best), so without this a
 * widget would keep showing stale numbers after a sync or goal change. Each widget reads the
 * SQLite database directly, so all this has to do is ask every placed provider to redraw.
 *
 * The broadcasts are explicit and stay inside the app.
 */
class WidgetRefreshModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WidgetRefresh")

    /** Returns the total number of placed widgets that were asked to redraw. */
    Function("refresh") {
      val context = appContext.reactContext ?: return@Function 0
      val manager = AppWidgetManager.getInstance(context)
      var total = 0

      for (providerName in PROVIDERS) {
        val provider = ComponentName(context.packageName, "${context.packageName}.$providerName")
        val ids = manager.getAppWidgetIds(provider)
        if (ids.isEmpty()) continue

        context.sendBroadcast(
          Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE).apply {
            component = provider
            putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
          }
        )
        total += ids.size
      }

      total
    }
  }

  companion object {
    private val PROVIDERS = listOf(
      "StepsWidgetProvider",
      "YearlyGoalsWidgetProvider",
      "RunGoalWidgetProvider",
      "CyclingGoalWidgetProvider",
      "SwimGoalWidgetProvider"
    )
  }
}
