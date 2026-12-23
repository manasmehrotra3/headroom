/**
 * Every table that goes into a backup, keyed by its SQL name. Kept apart from backup.ts
 * so a test can check it against the schema without opening the database.
 * A new table in schema.ts must be added here, or it silently drops out of backups.
 */
import * as schema from '@/db/schema';

export const BACKUP_TABLES = {
  profile: schema.profile,
  settings: schema.settings,
  equipment: schema.equipment,
  schedule_template: schema.scheduleTemplate,
  sync_state: schema.syncState,
  body_measurements: schema.bodyMeasurements,
  progress_photos: schema.progressPhotos,
  workout_logs: schema.workoutLogs,
  set_logs: schema.setLogs,
  activities: schema.activities,
  sleep_sessions: schema.sleepSessions,
  daily_metrics: schema.dailyMetrics,
  checkins: schema.checkins,
  planned_sessions: schema.plannedSessions,
  plan_changes: schema.planChanges,
  run_fitness: schema.runFitness,
  races: schema.races,
  foods: schema.foods,
  food_servings: schema.foodServings,
  recipes: schema.recipes,
  recipe_ingredients: schema.recipeIngredients,
  food_logs: schema.foodLogs,
  favorites: schema.favorites,
  nutrition_targets: schema.nutritionTargets,
  meal_plan_items: schema.mealPlanItems,
  grocery_checks: schema.groceryChecks,
  meal_combos: schema.mealCombos,
  meal_combo_items: schema.mealComboItems,
} as const;
