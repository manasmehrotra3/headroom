const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod, withStringsXml } = require('expo/config-plugins');

/**
 * Android home screen widgets for yearly distance goals (Running, Cycling, Swimming in miles):
 * 1. YearlyGoalsWidgetProvider: Combined stacked progress bars with vertical YTD pace markers.
 * 2. RunGoalWidgetProvider / CyclingGoalWidgetProvider / SwimGoalWidgetProvider:
 *    Dedicated per-sport widgets with a scalloped completion badge, pace bar, and weekly target.
 *
 * All four read directly from SQLite/headroom.db so Android can refresh them without booting JS.
 */

const sharedDataKt = (androidPackage) => `package ${androidPackage}

import android.app.PendingIntent
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import java.io.File
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round
import kotlin.math.roundToInt
import kotlin.math.sin

internal enum class GoalSport(
    val dbKey: String,
    val title: String,
    val shortName: String,
    val colorInt: Int,
    val badgeBgInt: Int
) {
    RUN("run", "Running", "Run", Color.parseColor("#3D9BE0"), Color.parseColor("#423D9BE0")),
    CYCLING("cycling", "Cycling", "Ride", Color.parseColor("#D9772B"), Color.parseColor("#42D9772B")),
    SWIM("swim", "Swimming", "Swim", Color.parseColor("#D45C9E"), Color.parseColor("#42D45C9E"))
}

internal data class YearlyGoalItemData(
    val sport: GoalSport,
    val doneMi: Double,
    val goalMi: Double,
    val remainingMi: Double,
    val progress: Double,
    val percent: Int,
    val paceDeltaMi: Double,
    val neededPerWeekMi: Double?,
    val hit: Boolean
) {
    val paceGood: Boolean get() = hit || paceDeltaMi >= -0.05

    val doneText: String get() = YearlyGoalsWidgetStore.formatMiles(doneMi)
    val goalText: String get() = YearlyGoalsWidgetStore.formatMiles(goalMi)

    val paceDeltaText: String
        get() {
            if (hit) return "Goal hit"
            val rounded = round(paceDeltaMi * 10.0) / 10.0
            if (abs(rounded) < 0.1) return "On pace"
            val prefix = if (rounded > 0) "+" else "-"
            return prefix + YearlyGoalsWidgetStore.formatMiles(abs(rounded)) + " mi"
        }

    val remainingLine: String
        get() {
            if (hit) {
                val bonus = doneMi - goalMi
                return if (bonus >= 0.1) "Goal hit · +" + YearlyGoalsWidgetStore.formatMiles(bonus) + " mi bonus" else "Goal hit"
            }
            val left = YearlyGoalsWidgetStore.formatMiles(remainingMi) + " mi left"
            return if (neededPerWeekMi != null) {
                left + " · " + YearlyGoalsWidgetStore.formatMiles(neededPerWeekMi) + " mi/wk"
            } else {
                left
            }
        }
}

internal data class YearlyGoalsData(
    val year: Int,
    val dayOfYear: Int,
    val daysInYear: Int,
    val elapsedFraction: Double,
    val items: List<YearlyGoalItemData>
) {
    val yearPercent: Int get() = (elapsedFraction * 100.0).roundToInt()
    fun itemFor(sport: GoalSport): YearlyGoalItemData? = items.firstOrNull { it.sport == sport }
}

internal object YearlyGoalsWidgetStore {
    private const val METERS_PER_MILE = 1609.344
    val COLOR_SUCCESS: Int = Color.parseColor("#7ADFA0")
    val COLOR_SUCCESS_BG: Int = Color.parseColor("#14492E")
    val COLOR_WARNING: Int = Color.parseColor("#F4C96B")

    private fun openDatabase(file: File): SQLiteDatabase {
        return try {
            SQLiteDatabase.openDatabase(file.path, null, SQLiteDatabase.OPEN_READWRITE)
        } catch (_: Exception) {
            SQLiteDatabase.openDatabase(file.path, null, SQLiteDatabase.OPEN_READONLY)
        }
    }

    fun formatMiles(miles: Double): String {
        val absVal = abs(miles)
        if (absVal >= 100.0) {
            return NumberFormat.getIntegerInstance(Locale.US).format(miles.roundToInt().toLong())
        }
        val rounded = round(miles * 10.0) / 10.0
        return if (rounded == round(rounded)) {
            NumberFormat.getIntegerInstance(Locale.US).format(rounded.toLong())
        } else {
            String.format(Locale.US, "%.1f", rounded)
        }
    }

    fun launchPendingIntent(context: Context, requestCode: Int): PendingIntent? {
        val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
        return PendingIntent.getActivity(
            context,
            requestCode,
            launch,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
    }

    fun read(context: Context): YearlyGoalsData {
        val cal = Calendar.getInstance()
        val year = cal.get(Calendar.YEAR)
        val daysInYear = cal.getActualMaximum(Calendar.DAY_OF_YEAR)
        val dayOfYear = cal.get(Calendar.DAY_OF_YEAR).coerceIn(1, daysInYear)
        val elapsedFraction = dayOfYear.toDouble() / daysInYear.toDouble()
        val daysRemaining = max(0, daysInYear - dayOfYear)

        val file = File(context.filesDir, "SQLite/headroom.db")
        if (!file.exists()) {
            return YearlyGoalsData(year, dayOfYear, daysInYear, elapsedFraction, emptyList())
        }

        var database: SQLiteDatabase? = null
        try {
            database = openDatabase(file)
            val goalsM = mutableMapOf<GoalSport, Double>()
            try {
                database.rawQuery(
                    "SELECT yearly_run_goal_m, yearly_cycling_goal_m, yearly_swim_goal_m FROM settings WHERE id = 1",
                    null
                ).use { cursor ->
                    if (cursor.moveToFirst()) {
                        if (!cursor.isNull(0) && cursor.getDouble(0) > 0.0) goalsM[GoalSport.RUN] = cursor.getDouble(0)
                        if (!cursor.isNull(1) && cursor.getDouble(1) > 0.0) goalsM[GoalSport.CYCLING] = cursor.getDouble(1)
                        if (!cursor.isNull(2) && cursor.getDouble(2) > 0.0) goalsM[GoalSport.SWIM] = cursor.getDouble(2)
                    }
                }
            } catch (_: Exception) {
                return YearlyGoalsData(year, dayOfYear, daysInYear, elapsedFraction, emptyList())
            }

            if (goalsM.isEmpty()) {
                return YearlyGoalsData(year, dayOfYear, daysInYear, elapsedFraction, emptyList())
            }

            val yearStart = String.format(Locale.US, "%04d-01-01", year)
            val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
            val totalsM = mutableMapOf<String, Double>()
            database.rawQuery(
                "SELECT type, SUM(distance_m) FROM activities WHERE duplicate_of IS NULL AND distance_m > 0 AND date >= ? AND date <= ? AND type IN ('run', 'cycling', 'swim') GROUP BY type",
                arrayOf(yearStart, today)
            ).use { cursor ->
                while (cursor.moveToNext()) {
                    val sportKey = cursor.getString(0)
                    if (!cursor.isNull(1)) totalsM[sportKey] = cursor.getDouble(1)
                }
            }

            val items = GoalSport.values().mapNotNull { sport ->
                val goalM = goalsM[sport] ?: return@mapNotNull null
                val doneM = totalsM[sport.dbKey] ?: 0.0
                val goalMi = goalM / METERS_PER_MILE
                val doneMi = doneM / METERS_PER_MILE
                val remainingMi = max(0.0, goalMi - doneMi)
                val ratio = doneM / goalM
                val progress = min(1.0, max(0.0, ratio))
                val percent = (ratio * 100.0).roundToInt()
                val hit = doneM >= goalM
                val expectedMi = goalMi * elapsedFraction
                val paceDeltaMi = doneMi - expectedMi
                val neededPerWeekMi = if (!hit && daysRemaining >= 7) remainingMi / (daysRemaining / 7.0) else null
                YearlyGoalItemData(
                    sport = sport,
                    doneMi = doneMi,
                    goalMi = goalMi,
                    remainingMi = remainingMi,
                    progress = progress,
                    percent = percent,
                    paceDeltaMi = paceDeltaMi,
                    neededPerWeekMi = neededPerWeekMi,
                    hit = hit
                )
            }

            return YearlyGoalsData(year, dayOfYear, daysInYear, elapsedFraction, items)
        } catch (_: Exception) {
            return YearlyGoalsData(year, dayOfYear, daysInYear, elapsedFraction, emptyList())
        } finally {
            database?.close()
        }
    }

    /** Renders a crisp rounded progress bar with a vertical white YTD pace tick mark. */
    fun renderPaceBarBitmap(
        context: Context,
        progress: Double,
        elapsedFraction: Double,
        fillColor: Int,
        barHeightDp: Float = 7f
    ): Bitmap {
        val density = context.resources.displayMetrics.density
        val widthPx = (260f * density).roundToInt().coerceAtLeast(240)
        val totalHeightPx = ((barHeightDp + 6f) * density).roundToInt().coerceAtLeast(14)
        val barHeightPx = barHeightDp * density
        val top = (totalHeightPx - barHeightPx) / 2f
        val bottom = top + barHeightPx
        val radius = barHeightPx / 2f

        val bitmap = Bitmap.createBitmap(widthPx, totalHeightPx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)

        // Track
        paint.color = Color.parseColor("#26FFFFFF")
        canvas.drawRoundRect(RectF(0f, top, widthPx.toFloat(), bottom), radius, radius, paint)

        // Fill
        val clamped = min(1.0, max(0.0, progress))
        if (clamped > 0.0) {
            val fillWidth = max(barHeightPx, (widthPx * clamped).toFloat()).coerceAtMost(widthPx.toFloat())
            paint.color = fillColor
            canvas.drawRoundRect(RectF(0f, top, fillWidth, bottom), radius, radius, paint)
        }

        // Vertical YTD pace tick mark
        val tickWidth = max(2f, 2f * density)
        val tickX = (widthPx * min(1.0, max(0.0, elapsedFraction))).toFloat()
            .coerceIn(tickWidth, widthPx - tickWidth)
        paint.color = Color.parseColor("#E0FFFFFF")
        canvas.drawRoundRect(
            RectF(tickX - tickWidth / 2f, top - 2f * density, tickX + tickWidth / 2f, bottom + 2f * density),
            tickWidth / 2f,
            tickWidth / 2f,
            paint
        )

        return bitmap
    }

    /** Renders the 10-lobed Material 3 Expressive scalloped badge matching Headroom's iOS widget. */
    fun renderScallopBitmap(context: Context, fillColor: Int, sizeDp: Float = 66f): Bitmap {
        val density = context.resources.displayMetrics.density
        val sizePx = (sizeDp * density).roundToInt().coerceAtLeast(64)
        val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = fillColor
            style = Paint.Style.FILL
        }

        val cx = sizePx / 2f
        val cy = sizePx / 2f
        val scale = sizePx / 100f
        val rOuter = 47f * scale
        val rInner = 40.5f * scale
        val lobes = 10.0
        val path = Path()
        for (i in 0..120) {
            val a = (i.toDouble() / 120.0) * Math.PI * 2.0
            val r = (rOuter + rInner) / 2.0 + ((rOuter - rInner) / 2.0) * cos(lobes * a)
            val x = (cx + r * cos(a)).toFloat()
            val y = (cy + r * sin(a)).toFloat()
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        path.close()
        canvas.drawPath(path, paint)
        return bitmap
    }
}
`;

const combinedProviderKt = (androidPackage) => `package ${androidPackage}

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.view.View
import android.widget.RemoteViews

/**
 * Combined Yearly Distance Goals widget (Option A: stacked bars with vertical YTD pace markers).
 * Shows only the sports that have a yearly goal set in Settings.
 */
class YearlyGoalsWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val views = buildViews(context)
        for (id in appWidgetIds) {
            appWidgetManager.updateAppWidget(id, views)
        }
    }

    private fun buildViews(context: Context): RemoteViews {
        val data = YearlyGoalsWidgetStore.read(context)
        val views = RemoteViews(context.packageName, R.layout.yearly_goals_widget)

        views.setTextViewText(R.id.yg_header_title, "\${data.year} DISTANCE GOALS")
        views.setTextViewText(R.id.yg_header_year_pct, "\${data.yearPercent}% of year")

        if (data.items.isEmpty()) {
            views.setViewVisibility(R.id.yg_empty, View.VISIBLE)
            views.setViewVisibility(R.id.yg_row_run, View.GONE)
            views.setViewVisibility(R.id.yg_row_cycling, View.GONE)
            views.setViewVisibility(R.id.yg_row_swim, View.GONE)
        } else {
            views.setViewVisibility(R.id.yg_empty, View.GONE)
            bindRow(
                context, views, data, GoalSport.RUN,
                R.id.yg_row_run, R.id.yg_run_label, R.id.yg_run_dist, R.id.yg_run_delta, R.id.yg_run_pct, R.id.yg_run_bar
            )
            bindRow(
                context, views, data, GoalSport.CYCLING,
                R.id.yg_row_cycling, R.id.yg_cycling_label, R.id.yg_cycling_dist, R.id.yg_cycling_delta, R.id.yg_cycling_pct, R.id.yg_cycling_bar
            )
            bindRow(
                context, views, data, GoalSport.SWIM,
                R.id.yg_row_swim, R.id.yg_swim_label, R.id.yg_swim_dist, R.id.yg_swim_delta, R.id.yg_swim_pct, R.id.yg_swim_bar
            )
        }

        YearlyGoalsWidgetStore.launchPendingIntent(context, 101)?.let {
            views.setOnClickPendingIntent(R.id.yg_root, it)
        }
        return views
    }

    private fun bindRow(
        context: Context,
        views: RemoteViews,
        data: YearlyGoalsData,
        sport: GoalSport,
        rowId: Int,
        labelId: Int,
        distId: Int,
        deltaId: Int,
        pctId: Int,
        barId: Int
    ) {
        val item = data.itemFor(sport)
        if (item == null) {
            views.setViewVisibility(rowId, View.GONE)
            return
        }
        views.setViewVisibility(rowId, View.VISIBLE)
        val tint = if (item.hit) YearlyGoalsWidgetStore.COLOR_SUCCESS else sport.colorInt
        views.setTextViewText(labelId, sport.shortName)
        views.setTextColor(labelId, tint)
        views.setTextViewText(distId, "\${item.doneText} / \${item.goalText} mi")
        views.setTextViewText(deltaId, item.paceDeltaText)
        views.setTextColor(
            deltaId,
            if (item.paceGood) YearlyGoalsWidgetStore.COLOR_SUCCESS else YearlyGoalsWidgetStore.COLOR_WARNING
        )
        views.setTextViewText(pctId, "\${item.percent}%")
        views.setImageViewBitmap(
            barId,
            YearlyGoalsWidgetStore.renderPaceBarBitmap(
                context = context,
                progress = item.progress,
                elapsedFraction = data.elapsedFraction,
                fillColor = tint,
                barHeightDp = if (data.items.size == 1) 9f else 6.5f
            )
        )
    }
}
`;

const singleSportBaseKt = (androidPackage) => `package ${androidPackage}

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.graphics.Color
import android.view.View
import android.widget.RemoteViews

/**
 * Shared base for the three dedicated per-sport yearly goal widgets (Option D: scalloped badge +
 * horizontal progress bar with vertical YTD pace marker + remaining weekly pace).
 */
abstract class SingleSportGoalWidgetProvider internal constructor(
    private val sport: GoalSport,
    private val requestCode: Int
) : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val views = buildViews(context)
        for (id in appWidgetIds) {
            appWidgetManager.updateAppWidget(id, views)
        }
    }

    private fun buildViews(context: Context): RemoteViews {
        val data = YearlyGoalsWidgetStore.read(context)
        val item = data.itemFor(sport)
        val views = RemoteViews(context.packageName, R.layout.single_sport_goal_widget)

        views.setTextViewText(R.id.ss_kicker, "\${data.year} \${sport.title.uppercase()}")
        views.setTextColor(R.id.ss_kicker, if (item?.hit == true) YearlyGoalsWidgetStore.COLOR_SUCCESS else sport.colorInt)

        if (item == null) {
            views.setViewVisibility(R.id.ss_content, View.GONE)
            views.setViewVisibility(R.id.ss_empty, View.VISIBLE)
            views.setTextViewText(
                R.id.ss_empty,
                "Set a yearly \${sport.title.lowercase()} goal in Headroom Settings."
            )
        } else {
            views.setViewVisibility(R.id.ss_empty, View.GONE)
            views.setViewVisibility(R.id.ss_content, View.VISIBLE)

            val tint = if (item.hit) YearlyGoalsWidgetStore.COLOR_SUCCESS else sport.colorInt
            val badgeBg = if (item.hit) YearlyGoalsWidgetStore.COLOR_SUCCESS_BG else sport.badgeBgInt
            val badgeFg = if (item.hit) YearlyGoalsWidgetStore.COLOR_SUCCESS else Color.WHITE

            views.setTextViewText(R.id.ss_done, item.doneText)
            views.setTextViewText(R.id.ss_goal, "of \${item.goalText} mi")
            views.setTextViewText(R.id.ss_remaining, item.remainingLine)
            views.setImageViewBitmap(
                R.id.ss_bar,
                YearlyGoalsWidgetStore.renderPaceBarBitmap(
                    context = context,
                    progress = item.progress,
                    elapsedFraction = data.elapsedFraction,
                    fillColor = tint,
                    barHeightDp = 7.5f
                )
            )
            views.setImageViewBitmap(
                R.id.ss_scallop,
                YearlyGoalsWidgetStore.renderScallopBitmap(context, badgeBg, 66f)
            )
            views.setTextViewText(R.id.ss_pct, "\${item.percent}%")
            views.setTextColor(R.id.ss_pct, badgeFg)
            views.setTextViewText(R.id.ss_delta, item.paceDeltaText)
            views.setTextColor(
                R.id.ss_delta,
                if (item.paceGood) YearlyGoalsWidgetStore.COLOR_SUCCESS else YearlyGoalsWidgetStore.COLOR_WARNING
            )
        }

        YearlyGoalsWidgetStore.launchPendingIntent(context, requestCode)?.let {
            views.setOnClickPendingIntent(R.id.ss_root, it)
        }
        return views
    }
}

class RunGoalWidgetProvider : SingleSportGoalWidgetProvider(GoalSport.RUN, 102)
class CyclingGoalWidgetProvider : SingleSportGoalWidgetProvider(GoalSport.CYCLING, 103)
class SwimGoalWidgetProvider : SingleSportGoalWidgetProvider(GoalSport.SWIM, 104)
`;

const YEARLY_WIDGET_BACKGROUND = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by plugins/withYearlyGoalsWidget.js -->
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <corners android:radius="26dp" />
    <gradient
        android:angle="315"
        android:startColor="#F0182A3B"
        android:centerColor="#F0131C26"
        android:endColor="#F0101418" />
    <stroke android:width="1dp" android:color="#2490CDFF" />
</shape>
`;

const combinedRowXml = (key, title) => `
    <LinearLayout
        android:id="@+id/yg_row_${key}"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="7dp"
        android:orientation="vertical">

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:gravity="center_vertical"
            android:orientation="horizontal">

            <TextView
                android:id="@+id/yg_${key}_label"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:text="${title}"
                android:textColor="#3D9BE0"
                android:textSize="12sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/yg_${key}_dist"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_marginStart="6dp"
                android:layout_weight="1"
                android:ellipsize="end"
                android:maxLines="1"
                android:text=""
                android:textColor="#BAC4D0"
                android:textSize="11sp" />

            <TextView
                android:id="@+id/yg_${key}_delta"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:layout_marginEnd="6dp"
                android:maxLines="1"
                android:text=""
                android:textColor="#7ADFA0"
                android:textSize="10sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/yg_${key}_pct"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:minWidth="30dp"
                android:gravity="end"
                android:text=""
                android:textColor="#FFFFFF"
                android:textSize="12sp"
                android:textStyle="bold" />
        </LinearLayout>

        <ImageView
            android:id="@+id/yg_${key}_bar"
            android:layout_width="match_parent"
            android:layout_height="13dp"
            android:layout_marginTop="2dp"
            android:contentDescription="@null"
            android:scaleType="fitXY" />
    </LinearLayout>`;

const COMBINED_LAYOUT = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by plugins/withYearlyGoalsWidget.js -->
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/yg_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/yearly_widget_background"
    android:gravity="center_vertical"
    android:orientation="vertical"
    android:paddingStart="16dp"
    android:paddingEnd="16dp"
    android:paddingTop="12dp"
    android:paddingBottom="12dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:gravity="center_vertical"
        android:orientation="horizontal">

        <TextView
            android:id="@+id/yg_header_title"
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:letterSpacing="0.08"
            android:text="DISTANCE GOALS"
            android:textColor="#BAC4D0"
            android:textSize="10sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/yg_header_year_pct"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text=""
            android:textColor="#BAC4D0"
            android:textSize="10sp" />
    </LinearLayout>

    <TextView
        android:id="@+id/yg_empty"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="10dp"
        android:text="Set a running, cycling, or swimming goal in Headroom Settings."
        android:textColor="#E1E7EF"
        android:textSize="12sp"
        android:visibility="gone" />
${combinedRowXml('run', 'Run')}
${combinedRowXml('cycling', 'Ride')}
${combinedRowXml('swim', 'Swim')}
</LinearLayout>
`;

const SINGLE_SPORT_LAYOUT = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by plugins/withYearlyGoalsWidget.js -->
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/ss_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/yearly_widget_background"
    android:gravity="center_vertical"
    android:orientation="vertical"
    android:paddingStart="16dp"
    android:paddingEnd="14dp"
    android:paddingTop="12dp"
    android:paddingBottom="12dp">

    <TextView
        android:id="@+id/ss_kicker"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:letterSpacing="0.08"
        android:text="YEARLY GOAL"
        android:textColor="#3D9BE0"
        android:textSize="10sp"
        android:textStyle="bold" />

    <TextView
        android:id="@+id/ss_empty"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="8dp"
        android:text="Set a yearly goal in Headroom Settings."
        android:textColor="#E1E7EF"
        android:textSize="12sp"
        android:visibility="gone" />

    <LinearLayout
        android:id="@+id/ss_content"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="4dp"
        android:baselineAligned="false"
        android:gravity="center_vertical"
        android:orientation="horizontal">

        <LinearLayout
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:orientation="vertical">

            <LinearLayout
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:baselineAligned="true"
                android:orientation="horizontal">

                <TextView
                    android:id="@+id/ss_done"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:text="0"
                    android:textColor="#FFFFFF"
                    android:textSize="26sp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/ss_goal"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:layout_marginStart="6dp"
                    android:ellipsize="end"
                    android:maxLines="1"
                    android:text=""
                    android:textColor="#BAC4D0"
                    android:textSize="12sp" />
            </LinearLayout>

            <ImageView
                android:id="@+id/ss_bar"
                android:layout_width="match_parent"
                android:layout_height="14dp"
                android:layout_marginTop="6dp"
                android:layout_marginEnd="10dp"
                android:contentDescription="@null"
                android:scaleType="fitXY" />

            <TextView
                android:id="@+id/ss_remaining"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="5dp"
                android:ellipsize="end"
                android:maxLines="1"
                android:text=""
                android:textColor="#BAC4D0"
                android:textSize="11sp" />
        </LinearLayout>

        <LinearLayout
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:layout_marginStart="6dp"
            android:gravity="center"
            android:orientation="vertical">

            <FrameLayout
                android:layout_width="64dp"
                android:layout_height="64dp">

                <ImageView
                    android:id="@+id/ss_scallop"
                    android:layout_width="64dp"
                    android:layout_height="64dp"
                    android:contentDescription="@null" />

                <TextView
                    android:id="@+id/ss_pct"
                    android:layout_width="64dp"
                    android:layout_height="64dp"
                    android:gravity="center"
                    android:text="0%"
                    android:textColor="#FFFFFF"
                    android:textSize="17sp"
                    android:textStyle="bold" />
            </FrameLayout>

            <TextView
                android:id="@+id/ss_delta"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:layout_marginTop="3dp"
                android:maxLines="1"
                android:text=""
                android:textColor="#7ADFA0"
                android:textSize="10sp"
                android:textStyle="bold" />
        </LinearLayout>
    </LinearLayout>
</LinearLayout>
`;

const widgetInfoXml = (descKey, layoutName, targetWidth, targetHeight, minWidthDp, minHeightDp) => `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by plugins/withYearlyGoalsWidget.js -->
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/${descKey}"
    android:initialLayout="@layout/${layoutName}"
    android:minHeight="${minHeightDp}dp"
    android:minWidth="${minWidthDp}dp"
    android:previewLayout="@layout/${layoutName}"
    android:resizeMode="horizontal|vertical"
    android:targetCellHeight="${targetHeight}"
    android:targetCellWidth="${targetWidth}"
    android:updatePeriodMillis="1800000"
    android:widgetCategory="home_screen|keyguard" />
`;

const WIDGET_SPECS = [
  {
    className: '.YearlyGoalsWidgetProvider',
    label: 'Yearly Distance Goals',
    descKey: 'yearly_goals_widget_description',
    desc: 'Running, cycling, and swimming yearly distance progress with pace markers',
    infoFile: 'yearly_goals_widget_info',
    layout: 'yearly_goals_widget',
    targetW: 4,
    targetH: 2,
    minW: 250,
    minH: 110,
  },
  {
    className: '.RunGoalWidgetProvider',
    label: 'Yearly Running Goal',
    descKey: 'run_goal_widget_description',
    desc: 'Yearly running miles against your goal and pace',
    infoFile: 'run_goal_widget_info',
    layout: 'single_sport_goal_widget',
    targetW: 4,
    targetH: 2,
    minW: 220,
    minH: 100,
  },
  {
    className: '.CyclingGoalWidgetProvider',
    label: 'Yearly Cycling Goal',
    descKey: 'cycling_goal_widget_description',
    desc: 'Yearly cycling miles against your goal and pace',
    infoFile: 'cycling_goal_widget_info',
    layout: 'single_sport_goal_widget',
    targetW: 4,
    targetH: 2,
    minW: 220,
    minH: 100,
  },
  {
    className: '.SwimGoalWidgetProvider',
    label: 'Yearly Swimming Goal',
    descKey: 'swim_goal_widget_description',
    desc: 'Yearly swimming miles against your goal and pace',
    infoFile: 'swim_goal_widget_info',
    layout: 'single_sport_goal_widget',
    targetW: 4,
    targetH: 2,
    minW: 220,
    minH: 100,
  },
];

function write(file, contents) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

module.exports = function withYearlyGoalsWidget(config) {
  config = withDangerousMod(config, [
    'android',
    (config) => {
      const android = config.modRequest.platformProjectRoot;
      const main = path.join(android, 'app', 'src', 'main');
      const androidPackage = config.android?.package;
      if (!androidPackage) throw new Error('withYearlyGoalsWidget needs expo.android.package to be set in app.json.');

      const javaDir = path.join(main, 'java', androidPackage.replace(/\./g, '/'));
      write(path.join(javaDir, 'YearlyGoalsWidgetData.kt'), sharedDataKt(androidPackage));
      write(path.join(javaDir, 'YearlyGoalsWidgetProvider.kt'), combinedProviderKt(androidPackage));
      write(path.join(javaDir, 'SingleSportGoalWidgetProvider.kt'), singleSportBaseKt(androidPackage));

      write(path.join(main, 'res', 'drawable', 'yearly_widget_background.xml'), YEARLY_WIDGET_BACKGROUND);
      write(path.join(main, 'res', 'layout', 'yearly_goals_widget.xml'), COMBINED_LAYOUT);
      write(path.join(main, 'res', 'layout', 'single_sport_goal_widget.xml'), SINGLE_SPORT_LAYOUT);

      for (const spec of WIDGET_SPECS) {
        write(
          path.join(main, 'res', 'xml', `${spec.infoFile}.xml`),
          widgetInfoXml(spec.descKey, spec.layout, spec.targetW, spec.targetH, spec.minW, spec.minH),
        );
      }
      return config;
    },
  ]);

  config = withStringsXml(config, (config) => {
    config.modResults = AndroidConfig.Strings.setStringItem(
      WIDGET_SPECS.map((spec) => ({
        $: { name: spec.descKey, translatable: 'false' },
        _: spec.desc,
      })),
      config.modResults,
    );
    return config;
  });

  return withAndroidManifest(config, (config) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    application.receiver = application.receiver ?? [];
    for (const spec of WIDGET_SPECS) {
      const already = application.receiver.some((r) => r.$['android:name'] === spec.className);
      if (!already) {
        application.receiver.push({
          $: { 'android:name': spec.className, 'android:exported': 'true', 'android:label': spec.label },
          'intent-filter': [{ action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }] }],
          'meta-data': [{ $: { 'android:name': 'android.appwidget.provider', 'android:resource': `@xml/${spec.infoFile}` } }],
        });
      }
    }
    return config;
  });
};
