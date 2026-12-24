import { closeAllSqliteConnectionsForTest, getRepository } from "../dist/data/index.js";

const report = await getRepository().auditNullOrgPlots();
console.log(JSON.stringify({ event: "org_plots_audit.dry_run", ...report }, null, 2));
closeAllSqliteConnectionsForTest();
