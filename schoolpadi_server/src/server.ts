import "dotenv/config";
import { app } from "./app.js";
import { env } from "./config/env.js";
import { startCbtDeadlineScheduler } from "./portals/cbt-scheduler.js";
import { startRegistrationEmailWorker } from "./registration/email-worker.js";
app.listen(env.PORT, () => {
  startCbtDeadlineScheduler();
  startRegistrationEmailWorker();
  console.log('Registration email worker configured.', {
    enabled: Boolean(env.RESEND_API_KEY && env.RESEND_FROM_EMAIL),
    from: env.RESEND_FROM_EMAIL ?? null,
  });
  console.log(`SchoolPadi API listening on port ${env.PORT}`);
});
