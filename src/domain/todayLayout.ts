export function todayLayout(hour: number, hasActivity: boolean) {
  const evening = hour >= 17;
  return { evening, showRecovery: hasActivity, promptCheckIn: !evening && !hasActivity };
}
