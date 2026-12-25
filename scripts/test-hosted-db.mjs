import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

function run() {
  const { SUPABASE_DEV_PROJECT_REF: ref, SUPABASE_DEV_DB_URL: connection, ...env } = process.env;
  if (!ref || !/^[a-z]{20}$/.test(ref) || !connection) {
    throw new Error("Set SUPABASE_DEV_PROJECT_REF and SUPABASE_DEV_DB_URL for the authorized hosted development project.");
  }

  const url = new URL(connection);
  const user = decodeURIComponent(url.username);
  const direct = url.hostname === `db.${ref}.supabase.co` && user === "postgres";
  const pooler = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) && user === `postgres.${ref}`;
  if (!["postgres:", "postgresql:"].includes(url.protocol) || (!direct && !pooler)
      || (url.port && url.port !== "5432") || url.pathname !== "/postgres" || url.hash || !url.password) {
    throw new Error("Expected the development project's direct or session pooler connection on port 5432.");
  }

  // Rebuild the connection from an allowlist. URI options cannot override the host or TLS.
  const testDirectory = new URL("../supabase/tests/", import.meta.url);
  const files = readdirSync(testDirectory).filter((file) => file.endsWith(".test.sql")).sort();
  if (!files.length) throw new Error("No hosted database test files were found.");
  let totalPassed = 0;

  for (const file of files) {
    const result = spawnSync("psql", [
      "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1",
      "-f", fileURLToPath(new URL(file, testDirectory)),
    ], {
      env: {
        ...env,
        PGHOST: url.hostname, PGHOSTADDR: "", PGPORT: "5432", PGUSER: user,
        PGDATABASE: "postgres", PGPASSWORD: decodeURIComponent(url.password),
        PGSERVICE: "", PGOPTIONS: "", PGSSLMODE: "verify-full",
        PGSSLROOTCERT: env.SUPABASE_DEV_SSL_ROOT_CERT || "system", PGCONNECT_TIMEOUT: "10",
      },
      encoding: "utf8",
      timeout: 45_000,
    });
    if (result.error) throw new Error("Could not run psql. Check the PostgreSQL client installation and connection timeout.");
    if (result.status !== 0) throw new Error("Hosted SQL verification failed. Check connectivity, TLS trust, credentials and migration state.");

    const lines = result.stdout.trim().split(/\r?\n/);
    const plan = lines.find((line) => /^1\.\.\d+$/.test(line));
    const passed = lines.filter((line) => /^ok \d+\b/.test(line)).length;
    if (!plan || passed !== Number(plan.slice(3)) || lines.some((line) => /^not ok\b/.test(line))) {
      throw new Error("Hosted permission assertions did not pass.");
    }
    totalPassed += passed;
  }
  console.log(`Hosted development database: ${totalPassed} assertions passed.`);
}

try {
  run();
} catch (error) {
  // A malformed URI can carry secrets in the exception's input property.
  console.error(error instanceof TypeError ? "Invalid hosted development database URL." : error.message);
  process.exitCode = 1;
}
