import type { ComponentType } from 'react';

import type { DateKey } from '@/domain/dates';
import { isNewMilestone, type Milestone, type MilestoneKind } from '@/domain/milestones';
import { ListRow } from '@/ui/cards';
import { formatMonthDay } from '@/ui/format';
import { BikeIcon, FoodIcon, HeartIcon, RunIcon, ScaleIcon, SwimIcon, TrainIcon, WalkIcon } from '@/ui/icons';
import { colors } from '@/ui/theme';

export const MILESTONE_ICONS: Record<MilestoneKind, ComponentType<{ color: string; size?: number }>> = {
  run: RunIcon,
  cycling: BikeIcon,
  swim: SwimIcon,
  weight: ScaleIcon,
  vo2: HeartIcon,
  strength: TrainIcon,
  steps: WalkIcon,
  protein: FoodIcon,
};

/** One milestone in a ListGroup. `first` and `last` come from the group. */
export function MilestoneRow({ milestone, today, onPress, ...position }: { milestone: Milestone; today: DateKey; onPress?: () => void; first?: boolean; last?: boolean }) {
  const Icon = MILESTONE_ICONS[milestone.kind];
  const isNew = isNewMilestone(milestone, today);
  return (
    <ListRow
      {...position}
      icon={<Icon color={isNew ? colors.onPrimary : colors.onSurface} size={21} />}
      title={milestone.title}
      subtitle={[formatMonthDay(milestone.date), milestone.detail].filter(Boolean).join(' · ')}
      value={milestone.value}
      caption={isNew ? 'New' : undefined}
      highlight={isNew}
      onPress={onPress}
    />
  );
}
