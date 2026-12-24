import { createBackup } from "./backup-lib.mjs";

const args = process.argv.slice(2);
const allowEmpty = args.includes("--allow-empty");
const requireEncryption = args.includes("--require-encryption") ? true : undefined;

try {
  const result = createBackup({ allowEmpty, requireEncryption });
  console.log(
    JSON.stringify({
      event: "backup.created",
      targetDir: result.targetDir,
      manifestPath: result.manifestPath,
      encrypted: result.manifest.encrypted,
      mediaFilesCount: result.manifest.media_files_count,
      dbSha256: result.manifest.db_sha256,
      pruned: result.pruned,
    })
  );
} catch (err) {
  console.error(`[backup] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
