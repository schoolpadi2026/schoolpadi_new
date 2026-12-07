import "dotenv/config";
import { app } from "./app.js";
import { env } from "./config/env.js";
import { startCbtDeadlineScheduler } from "./portals/cbt-scheduler.js";
import { startRegistrationEmailWorker } from "./registration/email-worker.js";
app.listen(env.PORT, () => {
  startCbtDeadlineScheduler();
  startRegistrationEmailWorker();
  console.log(`SchoolPadi API listening on port ${env.PORT}`);
});
