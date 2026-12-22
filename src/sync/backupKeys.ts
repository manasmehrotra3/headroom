/** Rows in sync_state for automatic backup. They describe this phone, so a restore never overwrites them. */
export const AUTO_BACKUP_KEYS = {
  folder: 'autoBackupFolder',
  /** Epoch ms of the last backup that worked. */
  last: 'autoBackupLastMs',
  /** Why the last attempt failed; empty when it worked. */
  error: 'autoBackupError',
} as const;
