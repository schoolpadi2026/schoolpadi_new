import { CbtRepository } from './cbt-repository.js';

/** The timer only wakes a database-backed deadline query; PostgreSQL time is authoritative. */
export function startCbtDeadlineScheduler(repository = new CbtRepository(), intervalMs = 15_000): NodeJS.Timeout {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void repository.expireDueAttempts().catch((error: unknown) => {
      console.error('CBT deadline processing failed:', error instanceof Error ? error.message : 'Unknown error');
      // A later tick retries. The database deadline remains authoritative.
    }).finally(() => { running = false; });
  }, intervalMs);
  timer.unref();
  return timer;
}
