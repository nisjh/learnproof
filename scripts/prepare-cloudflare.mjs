import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Prepare the existing built Worker for an explicitly selected user-owned account.
// This never creates resources, applies migrations, or deploys anything.
const root = fileURLToPath(new URL("../", import.meta.url));
const [
  accountId,
  databaseId,
  databaseName = "learnproof-classroom",
  workerName = "learnproof-classroom",
] = process.argv.slice(2);
if (
  !/^[a-f0-9]{32}$/i.test(accountId ?? "") ||
  !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
    databaseId ?? "",
  ) ||
  databaseId === "00000000-0000-4000-8000-000000000000"
) {
  throw Error(
    "Usage: node scripts/prepare-cloudflare.mjs <Cloudflare account ID> <real D1 database ID> [database name] [Worker name]",
  );
}
if (
  ![databaseName, workerName].every((value) =>
    /^[a-z][a-z0-9-]{1,62}$/.test(value),
  )
)
  throw Error("Use lowercase names containing letters, numbers and hyphens.");
const buildDirectory = resolve(root, "dist/server");
const built = JSON.parse(
  readFileSync(resolve(buildDirectory, "wrangler.json"), "utf8"),
);
const main = resolve(buildDirectory, built.main);
const assets = resolve(buildDirectory, built.assets.directory);
if (!existsSync(main) || !existsSync(assets))
  throw Error("Run npm run build before preparing deployment.");
const output = resolve(root, "outputs/cloudflare/wrangler.json");
const configuration = {
  name: workerName,
  account_id: accountId,
  main,
  compatibility_date: built.compatibility_date,
  compatibility_flags: built.compatibility_flags,
  no_bundle: true,
  rules: built.rules,
  assets: { ...built.assets, directory: assets },
  d1_databases: [
    {
      binding: "DB",
      database_name: databaseName,
      database_id: databaseId,
      migrations_dir: resolve(root, "drizzle"),
    },
  ],
  workers_dev: true,
  // The deployed classroom D1 primary is in ICN; avoid repeated intercontinental SQL round trips.
  placement: { region: "aws:ap-northeast-2" },
  observability: { enabled: true },
};
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(configuration, null, 2) + "\n");
console.log(
  JSON.stringify({
    configuration: output,
    worker: workerName,
    database: databaseName,
    deployed: false,
  }),
);
