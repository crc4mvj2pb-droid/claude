/** Worker de file d'attente (JOB_RUNNER=worker) : analyses et rendus Cycles hors du serveur web. */
import { reapStale, runJob } from "../src/server/jobs";
let stop = false;
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { stop = true; });
if (!process.env.DATABASE_URL) { console.error("Le worker séparé demande DATABASE_URL (PostgreSQL)."); process.exit(1); }
async function main() {
  console.log("Worker prêt.");
  for (let n = 0; !stop; n++) {
    if (n % 30 === 0) await reapStale();
    if (!(await runJob())) await new Promise((r) => setTimeout(r, 1500));
  }
  process.exit(0);
}
void main();
