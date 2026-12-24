import { restoreBackup } from "./backup-lib.mjs";

function parseArgs(argv) {
  const out = { verifyMedia: true };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--from" && argv[i + 1]) out.from = argv[++i];
    else if (argv[i] === "--to" && argv[i + 1]) out.to = argv[++i];
    else if (argv[i] === "--skip-media-check") out.verifyMedia = false;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));

try {
  const result = restoreBackup({
    fromDir: args.from,
    targetDataDir: args.to,
    verifyMedia: args.verifyMedia,
  });
  console.log(JSON.stringify(result));
} catch (err) {
  console.error(`[restore] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
