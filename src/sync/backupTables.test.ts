import { getTableName, is } from 'drizzle-orm';
import { SQLiteTable } from 'drizzle-orm/sqlite-core';

import * as schema from '@/db/schema';
import { BACKUP_TABLES } from './backupTables';

const schemaTables = Object.values(schema as Record<string, unknown>).filter((value): value is SQLiteTable => is(value, SQLiteTable));

describe('BACKUP_TABLES', () => {
  it('includes every table in the schema', () => {
    const backedUp = new Set(Object.keys(BACKUP_TABLES));
    const missing = schemaTables.map(getTableName).filter((name) => !backedUp.has(name));
    expect(missing).toEqual([]);
  });

  it('keys each table by its real SQL name', () => {
    for (const [key, table] of Object.entries(BACKUP_TABLES)) expect(getTableName(table)).toBe(key);
  });

  it('includes races', () => {
    expect(BACKUP_TABLES.races).toBe(schema.races);
  });
});
