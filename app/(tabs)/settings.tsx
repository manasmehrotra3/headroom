import { desc, eq, isNotNull } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { db } from '@/db/client';
import { dailyMetrics, equipment, settings } from '@/db/schema';
import { formatTimeOfDay12h, parseTimeOfDay } from '@/domain/dates';
import { formatGoalMiles, YEARLY_GOAL_SPORTS, YEARLY_SPORT_META } from '@/domain/yearlyGoals';
import { metersToMiles } from '@/domain/units';
import { TabHeader } from '@/features/navigation/TabHeader';
import { PHONE_HEALTH } from '@/sources/phoneHealth';
import { Body, Card, RowGroup, RowLink, Screen, SectionLabel } from '@/ui/components';
import { DISCLAIMER } from '@/ui/disclaimer';
import { ConnectedButtonGroup, segmentedCorners } from '@/ui/expressive';
import {
  CalendarIcon,
  CheckIcon,
  FoodIcon,
  GearIcon,
  HeartIcon,
  ProgressIcon,
  RunIcon,
  ScaleIcon,
  SettingsIcon,
  TodayIcon,
  TrainIcon,
} from '@/ui/icons';
import { M3Checkmark, M3Enter, M3Pressable } from '@/ui/motion';
import {
  colorScheme,
  colors,
  font,
  FONT_PAIRS,
  paletteLabel,
  previewTypeface,
  radius,
  space,
  THEME_PALETTES,
  themedStyles,
  typeface,
  type FontPair,
  type ThemeMode,
  type ThemePalette,
} from '@/ui/theme';

const THEME_OPTIONS = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
] as const satisfies readonly { id: ThemeMode; label: string }[];

export default function SettingsTab() {
  const { data: settingsRows } = useLiveQuery(db.select().from(settings));
  const { data: availableEquipment } = useLiveQuery(db.select().from(equipment).where(eq(equipment.available, true)));
  const { data: vo2Rows } = useLiveQuery(
    db.select({ vo2Max: dailyMetrics.vo2Max }).from(dailyMetrics).where(isNotNull(dailyMetrics.vo2Max)).orderBy(desc(dailyMetrics.date)).limit(1),
  );
  const latestVo2 = vo2Rows[0]?.vo2Max ?? null;
  const current = settingsRows[0];
  const notificationMinutes = parseTimeOfDay(current?.notificationTime ?? '');
  const activePalette: ThemePalette = current?.themePalette ?? 'ocean';
  const activeFont: FontPair = current?.fontPair ?? 'system';
  const scheme = colorScheme();
  const yearlyGoalsValue = (() => {
    const set = YEARLY_GOAL_SPORTS.flatMap((sport) => {
      const m = sport === 'run' ? current?.yearlyRunGoalM : sport === 'cycling' ? current?.yearlyCyclingGoalM : current?.yearlySwimGoalM;
      return m && m > 0 ? [{ sport, m }] : [];
    });
    if (set.length === 0) return 'not set';
    if (set.length === 1) return `${formatGoalMiles(metersToMiles(set[0].m))} mi ${YEARLY_SPORT_META[set[0].sport].short.toLowerCase()}`;
    return set.map((item) => YEARLY_SPORT_META[item.sport].short).join(' · ');
  })();

  const updateAppearance = (patch: Partial<{ themeMode: ThemeMode; themePalette: ThemePalette; fontPair: FontPair }>) => {
    db.update(settings).set(patch).where(eq(settings.id, 1)).run();
  };

  return (
    <Screen bottomInset>
      <TabHeader title="Settings" subtitle={`Material You ${paletteLabel(activePalette)} · All data stays on this phone.`} showSettings={false} />

      <M3Enter index={0}>
        <SectionLabel>You</SectionLabel>
        <RowGroup>
          <RowLink icon={<ScaleIcon color={colors.primary} size={18} />} label="Body & goals" onPress={() => router.push('/edit/body')} />
          <RowLink icon={<RunIcon color={colors.primary} size={18} />} label="Running & watch" onPress={() => router.push('/edit/running')} />
          <RowLink icon={<FoodIcon color={colors.primary} size={18} />} label="Diet" onPress={() => router.push('/edit/diet')} />
          <RowLink icon={<FoodIcon color={colors.primary} size={18} />} label="Food photo AI" onPress={() => router.push('/edit/foodai')} />
          <RowLink icon={<HeartIcon color={colors.primary} size={18} />} label="Injuries & niggles" onPress={() => router.push('/edit/injuries')} />
        </RowGroup>
      </M3Enter>

      <M3Enter index={1}>
        <SectionLabel>Training</SectionLabel>
        <RowGroup>
          <RowLink icon={<TrainIcon color={colors.primary} size={18} />} label="YMCA equipment" value={`${availableEquipment.length} items`} onPress={() => router.push('/edit/equipment')} />
          <RowLink icon={<CalendarIcon color={colors.primary} size={18} />} label="Weekly schedule" onPress={() => router.push('/edit/schedule')} />
          <RowLink icon={<SettingsIcon color={colors.primary} size={18} />} label="Effort scale" value={current?.effortScale === 'rir' ? 'RIR' : 'RPE'} onPress={() => router.push('/edit/effort')} />
          <RowLink icon={<RunIcon color={colors.primary} size={18} />} label="Running paces (VDOT)" onPress={() => router.push('/edit/paces')} />
          <RowLink icon={<ProgressIcon color={colors.primary} size={18} />} label="VO2 max" value={latestVo2 ? latestVo2.toFixed(1) : 'none yet'} onPress={() => router.push('/edit/vo2')} />
          <RowLink icon={<ProgressIcon color={colors.primary} size={18} />} label="Yearly distance goals" value={yearlyGoalsValue} onPress={() => router.push('/edit/yearly-goals')} />
          <RowLink icon={<TodayIcon color={colors.primary} size={18} />} label="Races & race plan" onPress={() => router.push('/edit/races')} />
          <RowLink icon={<RunIcon color={colors.primary} size={18} />} label="Run history" onPress={() => router.push('/insights/runs')} />
          <RowLink icon={<TrainIcon color={colors.primary} size={18} />} label="Exercise library" onPress={() => router.push('/exercises')} />
        </RowGroup>
      </M3Enter>

      <M3Enter index={2}>
        <SectionLabel>Data</SectionLabel>
        <RowGroup>
          <RowLink
            icon={<HeartIcon color={colors.tertiary} size={18} />}
            label={`Garmin & ${PHONE_HEALTH.name}`}
            value={current?.dataSource === 'mock' ? 'demo data' : current?.dataSource === 'garmin_api' ? 'Garmin direct' : current?.healthConnectConnected ? 'connected' : 'not connected'}
            onPress={() => router.push('/edit/health')}
          />
          <RowLink icon={<TodayIcon color={colors.tertiary} size={18} />} label="Notifications" value={notificationMinutes === null ? undefined : formatTimeOfDay12h(notificationMinutes)} onPress={() => router.push('/edit/notifications')} />
          <RowLink icon={<CalendarIcon color={colors.tertiary} size={18} />} label="Sleep & step goals" onPress={() => router.push('/edit/routine')} />
          <RowLink icon={<ProgressIcon color={colors.tertiary} size={18} />} label="Progress photos" onPress={() => router.push('/edit/photos')} />
          <RowLink icon={<GearIcon color={colors.tertiary} size={18} />} label="Backup & restore" onPress={() => router.push('/edit/backup')} />
        </RowGroup>
      </M3Enter>

      <M3Enter index={3}>
        <SectionLabel>Appearance</SectionLabel>
        <Card tone="low">
          <Text style={styles.subLabel}>Color mode</Text>
          <ConnectedButtonGroup
            options={THEME_OPTIONS}
            value={current?.themeMode ?? 'dark'}
            onChange={(themeMode) => updateAppearance({ themeMode })}
            size="large"
          />

          <Text style={[styles.subLabel, { marginTop: space.sm }]}>Curated palette</Text>
          <View style={styles.paletteGrid}>
            {THEME_PALETTES.map((p) => {
              const selected = activePalette === p.id;
              const [bg, pri, ter] = scheme === 'light' ? p.preview.light : p.preview.dark;
              return (
                <M3Pressable
                  key={p.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => updateAppearance({ themePalette: p.id })}
                  haptic="select"
                  scaleTo={0.95}
                  style={[styles.paletteCard, selected && styles.paletteCardOn]}
                >
                  <View style={styles.swatchRow}>
                    <View style={[styles.swatchDot, { backgroundColor: bg, borderWidth: 1, borderColor: colors.outlineVariant }]} />
                    <View style={[styles.swatchDot, { backgroundColor: pri, marginLeft: -6 }]} />
                    <View style={[styles.swatchDot, { backgroundColor: ter, marginLeft: -6 }]} />
                    <View style={{ flex: 1 }} />
                    <M3Checkmark visible={selected} style={styles.selectedBadge}>
                      <CheckIcon color={colors.onPrimary} size={13} />
                    </M3Checkmark>
                  </View>
                  <Text style={[styles.paletteName, selected && { color: colors.onPrimaryContainer }]}>{p.label}</Text>
                  <Text style={[styles.paletteDesc, selected && { color: colors.onPrimaryContainer, opacity: 0.82 }]} numberOfLines={2}>
                    {p.description}
                  </Text>
                </M3Pressable>
              );
            })}
          </View>

          <Text style={[styles.subLabel, { marginTop: space.sm }]}>Typography pairing</Text>
          <View style={styles.fontStack}>
            {FONT_PAIRS.map((pair, idx) => {
              const selected = activeFont === pair.id;
              return (
                <M3Pressable
                  key={pair.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => updateAppearance({ fontPair: pair.id })}
                  haptic="select"
                  scaleTo={0.98}
                  style={[
                    styles.fontRow,
                    segmentedCorners(idx === 0, idx === FONT_PAIRS.length - 1),
                    selected && styles.fontRowOn,
                  ]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={styles.fontTopLine}>
                      <Text style={[styles.fontTitle, previewTypeface(pair.id, 'title'), selected && { color: colors.onPrimaryContainer }]}>
                        {pair.label}
                      </Text>
                      <Text style={[styles.fontMeta, previewTypeface(pair.id, 'bodyMedium'), selected && { color: colors.onPrimaryContainer, opacity: 0.85 }]}>
                        {pair.description}
                      </Text>
                    </View>
                    <Text style={[styles.fontSample, previewTypeface(pair.id, 'body'), selected && { color: colors.onPrimaryContainer, opacity: 0.8 }]}>
                      {pair.sampleBody}
                    </Text>
                  </View>
                  <M3Checkmark visible={selected} style={styles.selectedBadge}>
                    <CheckIcon color={colors.onPrimary} size={14} />
                  </M3Checkmark>
                </M3Pressable>
              );
            })}
          </View>

          <Body dim>Changes repaint the whole app immediately. System mode follows your phone&apos;s light or dark setting.</Body>
        </Card>
      </M3Enter>

      <M3Enter index={4}>
        <SectionLabel>About</SectionLabel>
        <Card tone="low">
          <Body dim>{DISCLAIMER}</Body>
          <Body dim>Version {Constants.expoConfig?.version}. All data is stored only on this phone. Exercise frames: free-exercise-db (public domain). Food values: IFCT 2017 where available; dishes are estimates.</Body>
        </Card>
      </M3Enter>
    </Screen>
  );
}

const styles = themedStyles(() => ({
  subLabel: {
    color: colors.onSurfaceVariant,
    fontSize: font.small,
    ...typeface('bodyMedium'),
  },
  paletteGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  paletteCard: {
    width: '48.4%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 5,
  },
  paletteCardOn: {
    backgroundColor: colors.primaryContainer,
  },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  swatchDot: {
    width: 22,
    height: 22,
    borderRadius: 99,
  },
  selectedBadge: {
    width: 22,
    height: 22,
    borderRadius: 99,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paletteName: {
    color: colors.onSurface,
    fontSize: font.body,
    ...typeface('heading'),
  },
  paletteDesc: {
    color: colors.onSurfaceVariant,
    fontSize: font.caption + 1,
    ...typeface('body'),
    lineHeight: 16,
  },
  fontStack: {
    gap: 3,
  },
  fontRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  fontRowOn: {
    backgroundColor: colors.primaryContainer,
  },
  fontTopLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space.sm,
    flexWrap: 'wrap',
  },
  fontTitle: {
    color: colors.onSurface,
    fontSize: font.body + 1,
  },
  fontMeta: {
    color: colors.primary,
    fontSize: font.caption + 1,
  },
  fontSample: {
    color: colors.onSurfaceVariant,
    fontSize: font.small - 1,
    lineHeight: 18,
  },
}));
