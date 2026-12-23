import { and, eq, gte, isNull, lte } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { db } from '@/db/client';
import { loadSettings } from '@/db/repos/profileRepo';
import { activities, settings } from '@/db/schema';
import { todayKey } from '@/domain/dates';
import { metersToMiles, milesToMeters } from '@/domain/units';
import {
  formatGoalMiles,
  formatRemainingLine,
  YEARLY_GOAL_SPORTS,
  YEARLY_SPORT_META,
  yearlyGoalsSummary,
  yearOf,
  yearStartKey,
  type YearlyGoalSport,
} from '@/domain/yearlyGoals';
import { EditScreen } from '@/features/settings/EditScreen';
import { publishWidget } from '@/sync/widget';
import { Body, Card, Field, SectionLabel } from '@/ui/components';
import { BikeIcon, RunIcon, SwimIcon } from '@/ui/icons';
import { M3Pressable, hapticSuccess } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

function initialMilesText(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters) || meters <= 0) return '';
  const mi = metersToMiles(meters);
  const rounded = Math.round(mi * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function parseGoalMiles(raw: string, label: string): { meters: number | null; error?: string } {
  const trimmed = raw.trim().replace(/,/g, '');
  if (!trimmed) return { meters: null };
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0) {
    return { meters: null, error: `${label} goal must be a positive number of miles (or leave blank to hide).` };
  }
  if (value > 100000) {
    return { meters: null, error: `${label} goal looks too large. Enter a realistic yearly distance in miles.` };
  }
  return { meters: milesToMeters(value) };
}

function SportGlyph({ sport, color }: { sport: YearlyGoalSport; color: string }) {
  if (sport === 'run') return <RunIcon color={color} size={20} />;
  if (sport === 'cycling') return <BikeIcon color={color} size={20} />;
  return <SwimIcon color={color} size={20} />;
}

function sportTint(sport: YearlyGoalSport): string {
  if (sport === 'run') return colors.sportRun;
  if (sport === 'cycling') return colors.sportCycling;
  return colors.sportSwim;
}

export default function EditYearlyGoals() {
  const today = todayKey();
  const year = yearOf(today);
  const [current] = useState(loadSettings);

  const [inputs, setInputs] = useState<Record<YearlyGoalSport, string>>({
    run: initialMilesText(current.yearlyRunGoalM),
    cycling: initialMilesText(current.yearlyCyclingGoalM),
    swim: initialMilesText(current.yearlySwimGoalM),
  });
  const [errors, setErrors] = useState<string[]>([]);

  const { data: ytdActivities } = useLiveQuery(
    db
      .select({
        date: activities.date,
        type: activities.type,
        distanceM: activities.distanceM,
        duplicateOf: activities.duplicateOf,
      })
      .from(activities)
      .where(and(gte(activities.date, yearStartKey(year)), lte(activities.date, today), isNull(activities.duplicateOf))),
    [year, today],
  );

  const ytdMilesBySport = useMemo(() => {
    const totals: Record<YearlyGoalSport, number> = { run: 0, cycling: 0, swim: 0 };
    for (const a of ytdActivities) {
      if (a.distanceM && a.distanceM > 0 && (a.type === 'run' || a.type === 'cycling' || a.type === 'swim')) {
        totals[a.type] += metersToMiles(a.distanceM);
      }
    }
    return totals;
  }, [ytdActivities]);

  const draftSummary = useMemo(() => {
    const parsed = {
      runM: parseGoalMiles(inputs.run, 'Running').meters,
      cyclingM: parseGoalMiles(inputs.cycling, 'Cycling').meters,
      swimM: parseGoalMiles(inputs.swim, 'Swimming').meters,
    };
    return yearlyGoalsSummary(parsed, ytdActivities, today);
  }, [inputs, ytdActivities, today]);

  const updateInput = (sport: YearlyGoalSport, value: string) => {
    setErrors([]);
    setInputs((prev) => ({ ...prev, [sport]: value }));
  };

  const onSave = () => {
    const runParsed = parseGoalMiles(inputs.run, 'Running');
    const cyclingParsed = parseGoalMiles(inputs.cycling, 'Cycling');
    const swimParsed = parseGoalMiles(inputs.swim, 'Swimming');

    const nextErrors = [runParsed.error, cyclingParsed.error, swimParsed.error].filter((e): e is string => Boolean(e));
    if (nextErrors.length > 0) {
      setErrors(nextErrors);
      return;
    }

    db.update(settings)
      .set({
        yearlyRunGoalM: runParsed.meters,
        yearlyCyclingGoalM: cyclingParsed.meters,
        yearlySwimGoalM: swimParsed.meters,
      })
      .where(eq(settings.id, 1))
      .run();

    publishWidget();
    hapticSuccess();
    router.back();
  };

  return (
    <EditScreen title="Yearly distance goals" errors={errors} onSave={onSave}>
      <Body dim>
        Set any combination of {year} distance goals in miles. Configured goals appear on your Today screen and in the home and lock screen widgets. Leave a sport blank to hide it.
      </Body>

      <SectionLabel>{year} Targets (miles)</SectionLabel>

      {YEARLY_GOAL_SPORTS.map((sport) => {
        const meta = YEARLY_SPORT_META[sport];
        const tint = sportTint(sport);
        const ytdMi = ytdMilesBySport[sport];
        const preview = draftSummary.items.find((item) => item.sport === sport);
        const hasValue = inputs[sport].trim().length > 0;

        return (
          <Card key={sport} style={styles.sportCard}>
            <View style={styles.sportHeader}>
              <View style={[styles.iconWell, { backgroundColor: `${tint}22` }]}>
                <SportGlyph sport={sport} color={tint} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sportTitle}>{meta.title}</Text>
                <Text style={styles.sportYtd}>
                  {formatGoalMiles(ytdMi)} mi logged so far in {year}
                </Text>
              </View>
              {hasValue ? (
                <M3Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Clear ${meta.title} goal`}
                  onPress={() => updateInput(sport, '')}
                  haptic="tap"
                  scaleTo={0.94}
                  style={styles.clearPill}
                >
                  <Text style={styles.clearText}>Clear</Text>
                </M3Pressable>
              ) : null}
            </View>

            <Field
              label={`${meta.title} goal (miles)`}
              value={inputs[sport]}
              onChangeText={(text) => updateInput(sport, text)}
              keyboardType="decimal-pad"
              placeholder={meta.placeholder}
              hint={
                preview
                  ? `${preview.percent}% complete · ${formatRemainingLine(preview)}`
                  : 'Leave empty to hide this sport from the tracker'
              }
            />
          </Card>
        );
      })}
    </EditScreen>
  );
}

const styles = themedStyles(() => ({
  sportCard: {
    gap: space.sm,
  },
  sportHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginBottom: space.xs,
  },
  iconWell: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sportTitle: {
    color: colors.onSurface,
    fontSize: font.body + 1,
    ...typeface('heading'),
  },
  sportYtd: {
    color: colors.onSurfaceVariant,
    fontSize: font.small - 1,
    ...typeface('body'),
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  clearPill: {
    backgroundColor: colors.surfaceHighest,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  clearText: {
    color: colors.onSurfaceVariant,
    fontSize: font.small - 1,
    ...typeface('bodyMedium'),
  },
}));
