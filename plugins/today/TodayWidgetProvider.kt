package HEADROOM_PACKAGE

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class TodayWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        for (id in ids) draw(context, manager, id, manager.getAppWidgetOptions(id))
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        draw(context, manager, id, options)
    }

    private fun draw(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        val now = Date()
        val key = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now)
        val json = context.getSharedPreferences("headroom_today", 0).getString("days", null)
        val day = runCatching { JSONObject(json ?: "{}").optJSONObject(key) }.getOrNull()
        val compact = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 280) < 250
        val short = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 140) < 104
        val layout = when {
            short -> R.layout.today_inline
            compact -> R.layout.today_small
            else -> R.layout.today_medium
        }
        val views = RemoteViews(context.packageName, layout)
        val title = day?.optString("title") ?: "Today's plan"
        val detail = day?.optString("detail") ?: "Open Headroom to sync"
        val minutes = day?.optInt("minutes", 0) ?: 0
        val durationFirst = compact && !short && minutes > 0
        views.setTextViewText(R.id.today_title, if (durationFirst) "$minutes min" else title)
        views.setTextViewText(R.id.today_detail, if (durationFirst) title else detail)
        if (!short) {
            views.setTextViewText(R.id.today_score, day?.optString("score") ?: "Readiness —")
            if (!compact) views.setTextViewText(R.id.today_date, SimpleDateFormat("EEE, MMM d", Locale.getDefault()).format(now))
        }
        val icon = when (day?.optString("kind")) {
            "run" -> R.drawable.today_run
            "swim" -> R.drawable.today_swim
            "bike" -> R.drawable.today_bike
            "strength" -> R.drawable.today_strength
            "mobility" -> R.drawable.today_mobility
            "tennis" -> R.drawable.today_tennis
            "race" -> R.drawable.today_race
            "done" -> R.drawable.today_done
            else -> R.drawable.today_rest
        }
        views.setImageViewResource(R.id.today_sport, icon)
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse("headroom:///today-plan"), context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        views.setOnClickPendingIntent(R.id.today_root, PendingIntent.getActivity(
            context, 33, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        ))
        manager.updateAppWidget(id, views)
    }
}
