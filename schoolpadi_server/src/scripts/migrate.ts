import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { QueryTypes } from 'sequelize';
import { assertDedicatedDatabase, sequelize } from '../config/database.js';

async function main(): Promise<void> {
  try {
    assertDedicatedDatabase();
    await sequelize.authenticate();
    await sequelize.query('CREATE TABLE IF NOT EXISTS schema_migrations (name varchar(255) PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const directory = resolve(process.cwd(), 'migrations');
    const files = (await readdir(directory)).filter((name) => /^\d+_[a-z0-9_]+\.sql$/.test(name)).sort();
    for (const name of files) {
      const applied = await sequelize.query<{ name: string }>('SELECT name FROM schema_migrations WHERE name = $name', { bind: { name }, type: QueryTypes.SELECT });
      if (applied.length) continue;
      const sql = await readFile(resolve(directory, name), 'utf8');
      await sequelize.transaction(async (transaction) => {
        await sequelize.query(sql, { transaction });
        await sequelize.query('INSERT INTO schema_migrations(name) VALUES ($name)', { bind: { name }, transaction });
      });
      console.log(`Applied ${name}`);
    }
    console.log('Migrations are up to date.');
  } catch (error) {
    console.error('Migration failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
}

void main();
