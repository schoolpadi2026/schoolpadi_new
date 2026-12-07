import { QueryTypes } from 'sequelize';
import { assertDedicatedDatabase, sequelize } from '../config/database.js';

async function main(): Promise<void> {
  try {
    assertDedicatedDatabase();
    await sequelize.authenticate();
    const rows = await sequelize.query<{ current_database: string }>('SELECT current_database()', { type: QueryTypes.SELECT });
    console.log(`PostgreSQL connection OK (${rows[0]?.current_database ?? 'database name unavailable'}).`);
  } catch (error) {
    console.error('PostgreSQL connection check failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
}

void main();
