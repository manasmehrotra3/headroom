const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const xml = 'xmlns:android="http://schemas.android.com/apk/res/android"';
const wrap = 'android:layout_width="wrap_content" android:layout_height="wrap_content"';
const stretch = 'android:layout_width="match_parent" android:layout_height="wrap_content"';
const fill = 'android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1"';
const row = (children, center = false) => `<LinearLayout ${stretch} android:orientation="horizontal" android:gravity="center_vertical" ${center ? 'android:layout_weight="1"' : ''}>${children}</LinearLayout>`;
const text = (id, sample, size, attrs = wrap, bold = false, lines = 1) =>
  `<TextView android:id="@+id/today_${id}" ${attrs} android:text="${sample}" android:textColor="@color/today_ink" android:textSize="${size}sp"
   android:fontFamily="${bold ? 'sans-serif-medium' : 'sans-serif'}" android:includeFontPadding="false" android:ellipsize="end" android:maxLines="${lines}"
   android:autoSizeTextType="uniform" android:autoSizeMinTextSize="${Math.min(size, 11)}sp" android:autoSizeMaxTextSize="${size}sp" android:autoSizeStepGranularity="1sp" />`;
const sport = (size) => `<ImageView android:id="@+id/today_sport" android:layout_width="${size}dp" android:layout_height="${size}dp"
   android:src="@drawable/today_run" android:importantForAccessibility="no" />`;
const root = (children, pad = 14) => `<LinearLayout ${xml} android:id="@+id/today_root" android:layout_width="match_parent" android:layout_height="match_parent"
  android:gravity="center_vertical" android:orientation="vertical" android:background="@drawable/today_background"
  android:paddingHorizontal="${pad}dp" android:paddingVertical="${pad - 4}dp">${children}</LinearLayout>`;
const summary = (size, lines) => `<LinearLayout ${fill} android:orientation="vertical">
  ${text('title', 'Easy run', size, stretch, true, lines)}
  ${text('detail', '40 min · Easy effort', 13, stretch + ' android:layout_marginTop="3dp"')}
</LinearLayout>`;
const score = text('score', 'Readiness 82', 12, fill, true);
const medium = root(
  row(`<ImageView android:layout_width="22dp" android:layout_height="22dp" android:src="@drawable/today_summit" android:importantForAccessibility="no" />` +
    text('label', 'Today', 13, fill + ' android:layout_marginStart="7dp"', true) + text('date', 'Tue, Mar 9', 12)) +
  row(summary(28, 2) + sport(66), true) + row(score + text('link', 'View plan ↗', 12, wrap, true)), 16);
const small = root(
  row(sport(24) + text('label', 'Today', 13, fill + ' android:layout_marginStart="6dp"', true)) +
  row(summary(26, 1), true) + row(score + text('link', '↗', 14)));
const inline = root(row(sport(32) + '<TextView android:layout_width="8dp" android:layout_height="1dp" />' + summary(17, 1)), 10);

const info = `<appwidget-provider ${xml} android:initialLayout="@layout/today_medium" android:previewLayout="@layout/today_medium"
   android:minWidth="250dp" android:minHeight="110dp" android:targetCellWidth="4" android:targetCellHeight="2"
   android:minResizeWidth="110dp" android:minResizeHeight="56dp" android:resizeMode="horizontal|vertical"
   android:widgetCategory="home_screen|keyguard" android:updatePeriodMillis="1800000" android:description="@string/today_description" />`;
const colors = (ink, bg, disc, glyph) => `<resources>
   <color name="today_ink">${ink}</color><color name="today_bg">${bg}</color>
   <color name="today_disc">${disc}</color><color name="today_glyph">${glyph}</color></resources>`;
const summit = `<vector ${xml} android:width="22dp" android:height="22dp" android:viewportWidth="100" android:viewportHeight="100">
  <path android:fillColor="#90E9B8" android:pathData="M0,50a50,50 0,1 0,100 0a50,50 0,1 0,-100 0"/>
  <path android:fillColor="#FCFFF4" android:pathData="M27,32a9,9 0,1 0,18 0a9,9 0,1 0,-18 0"/>
  <path android:strokeColor="#103C3F" android:strokeWidth="10" android:strokeLineJoin="round" android:strokeLineCap="round" android:pathData="M19,66L35,51L44,58L61,31L79,66"/>
</vector>`;

// Same sport silhouettes as the training cards, on the Material scallop.
const paths = {
  run: 'M15,3a1.8,1.8 0,1 0,0.01 0M6,21l3.5,-5.5 3,2 1.5,4.5M9.5,15.5l2,-5.5 3.5,2 3,1M7,11.5l3,-2.5 3.5,1',
  bike: 'M2,17a3.5,3.5 0,1 0,7 0a3.5,3.5 0,1 0,-7 0M15,17a3.5,3.5 0,1 0,7 0a3.5,3.5 0,1 0,-7 0M5.5,17L9,9.5h6.5L18.5,17M9,9.5l3,7.5h-6.5M14,6h2.5l-1,3.5',
  swim: 'M16,4.7a1.8,1.8 0,1 0,0.01 0M4,11.5l4,-2.5 3.5,2.5 3,-1M2,16q2,2 5,0t5,0t5,0t5,0M2,20q2,2 5,0t5,0t5,0t5,0',
  strength: 'M2,10v4M5,7v10M8,5v14M8,12h8M16,5v14M19,7v10M22,10v4',
  mobility: 'M12,2.7a1.8,1.8 0,1 0,0.01 0M4,10l8,1.5 8,-1.5M12,11.5v4M8.5,21l3.5,-5.5 3.5,5.5',
  tennis: 'M2.5,12a9.5,9.5 0,1 0,19 0a9.5,9.5 0,1 0,-19 0M5.3,5.3c3.2,3.2 3.2,10.2 0,13.4M18.7,5.3c-3.2,3.2 -3.2,10.2 0,13.4',
  race: 'M5,22V4q3,-2 7,0t7,0v10q-3,2 -7,0t-7,0',
  done: 'M4,12l5,5 11,-11',
  rest: 'M20,14.5A8.5,8.5 0,0 1,9.5 4A8.5,8.5 0,1 0,20 14.5Z',
};
const scallop = Array.from({ length: 160 }, (_, i) => {
  const a = i * Math.PI / 80;
  const r = 47 + 3 * Math.cos(10 * a);
  return (50 + r * Math.cos(a)).toFixed(2) + ',' + (50 + r * Math.sin(a)).toFixed(2);
}).join('L');
const badge = (d) => `<vector ${xml} android:width="66dp" android:height="66dp" android:viewportWidth="100" android:viewportHeight="100">
  <path android:fillColor="@color/today_disc" android:pathData="M${scallop}Z"/>
  <group android:scaleX="2.4" android:scaleY="2.4" android:translateX="21.2" android:translateY="21.2">
    <path android:pathData="${d}" android:strokeColor="@color/today_glyph" android:strokeWidth="2.1" android:strokeLineJoin="round" android:strokeLineCap="round"/>
  </group>
</vector>`;

module.exports = function withTodayWidget(config) {
  config = withDangerousMod(config, ['android', (mod) => {
    const pkg = mod.android.package;
    const write = (name, content) => {
      const file = path.join(mod.modRequest.platformProjectRoot, 'app/src/main', name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content);
    };
    const source = fs.readFileSync(path.join(__dirname, 'today/TodayWidgetProvider.kt'), 'utf8');
    write('java/' + pkg.replaceAll('.', '/') + '/TodayWidgetProvider.kt', source.replace('HEADROOM_PACKAGE', pkg));
    write('res/layout/today_medium.xml', medium);
    write('res/layout/today_small.xml', small);
    write('res/layout/today_inline.xml', inline);
    write('res/xml/today_widget_info.xml', info);
    write('res/values/today_strings.xml', '<resources><string name="today_description">Your workout and readiness. Tap to open the plan.</string></resources>');
    write('res/values/today_colors.xml', colors('#002C49', '#CFE7FF', '#005187', '#FFFFFF'));
    write('res/values-night/today_colors.xml', colors('#E3F3FF', '#003F60', '#A8D9FF', '#00344F'));
    write('res/drawable/today_background.xml', `<shape ${xml} android:shape="rectangle"><solid android:color="@color/today_bg"/><corners android:radius="28dp"/></shape>`);
    write('res/drawable/today_summit.xml', summit);
    for (const [name, d] of Object.entries(paths)) write('res/drawable/today_' + name + '.xml', badge(d));
    return mod;
  }]);
  return withAndroidManifest(config, (mod) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    app.receiver ??= [];
    if (!app.receiver.some((r) => r.$['android:name'] === '.TodayWidgetProvider')) {
      app.receiver.push({
        $: { 'android:name': '.TodayWidgetProvider', 'android:exported': 'false', 'android:label': 'Today' },
        'intent-filter': [{ action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }] }],
        'meta-data': [{ $: { 'android:name': 'android.appwidget.provider', 'android:resource': '@xml/today_widget_info' } }],
      });
    }
    return mod;
  });
};
