import { autoBackupName, expiredBackups, isBackupDue } from './backupSchedule';

const files = (...names: string[]) => names.map((name) => ({ name }));
const names = (list: { name: string }[]) => list.map((f) => f.name).sort();

describe('autoBackupName', () => {
  it('sorts by time as plain text', () => {
    expect(autoBackupName('2026-12-21', new Date(2026, 11, 21, 7, 5, 9))).toBe('headroom-auto-2026-12-21-070509.json');
  });
});

describe('isBackupDue', () => {
  it('is due once a day', () => {
    expect(isBackupDue(null, '2026-12-21')).toBe(true);
    expect(isBackupDue('2026-12-20', '2026-12-21')).toBe(true);
    expect(isBackupDue('2026-12-21', '2026-12-21')).toBe(false);
  });
});

describe('expiredBackups', () => {
  it('keeps the newest from each recent day', () => {
    const out = expiredBackups(
      files('headroom-auto-2026-12-19-040000.json', 'headroom-auto-2026-12-21-040000.json', 'headroom-auto-2026-12-21-220000.json', 'headroom-auto-2026-12-20-040000.json'),
      2,
    );
    expect(names(out)).toEqual(['headroom-auto-2026-12-19-040000.json', 'headroom-auto-2026-12-21-040000.json']);
  });

  it('backing up many times in one day never pushes out earlier days', () => {
    const today = Array.from({ length: 9 }, (_, i) => `headroom-auto-2026-12-21-100${i}00.json`);
    expect(names(expiredBackups(files('headroom-auto-2026-12-20-040000.json', ...today), 7))).not.toContain('headroom-auto-2026-12-20-040000.json');
  });

  it("recognises Android's numbered copies", () => {
    expect(names(expiredBackups(files('headroom-auto-2026-12-21-040000.json', 'headroom-auto-2026-12-21-040000 (1).json'), 7))).toHaveLength(1);
  });

  it('never touches manual exports or other files', () => {
    expect(expiredBackups(files('headroom-backup-2020-01-01.json', 'taxes.pdf', 'headroom-auto-notes.json'), 0)).toEqual([]);
  });
});
