import { spawnSync } from "node:child_process";

export function sqlValue(value) {
  if (value === null) return "null";
  if (typeof value === "boolean") return String(value);
  if (typeof value === "number" && Number.isSafeInteger(value)) return String(value);
  if (typeof value !== "string" || value.includes("\0")) throw new Error("Unsupported seed SQL value.");
  return "'" + value.replaceAll("'", "''") + "'";
}

export function getTarget(env, options) {
  const environment = options.environment;
  if (!["development", "production"].includes(environment)) throw new Error("Explicitly choose --environment=development or --environment=production.");
  const prefix = environment === "development" ? "SUPABASE_DEV" : "SUPABASE_PROD";
  const ref = env[`${prefix}_PROJECT_REF`];
  if (!/^[a-z]{20}$/.test(ref ?? "")) throw new Error(`Set ${prefix}_PROJECT_REF.`);
  if (env.SUPABASE_DEV_PROJECT_REF && env.SUPABASE_DEV_PROJECT_REF === env.SUPABASE_PROD_PROJECT_REF) {
    throw new Error("Development and production must use different hosted project references.");
  }
  if (options.write && options.confirmRef !== ref) throw new Error(`Explicit target approval is required: --confirm-ref=${ref}`);
  if (options.devOnly && environment !== "development") throw new Error("Synthetic account, file and data operations are development-only.");

  let url;
  try {
    url = new URL(env[`${prefix}_DB_URL`]);
  } catch {
    throw new Error(`Set ${prefix}_DB_URL to the hosted Postgres connection string.`);
  }
  const user = decodeURIComponent(url.username);
  const direct = url.hostname === `db.${ref}.supabase.co` && user === "postgres";
  const pooler = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) && user === `postgres.${ref}`;
  if (!["postgres:", "postgresql:"].includes(url.protocol) || (!direct && !pooler) ||
      (url.port && url.port !== "5432") || url.pathname !== "/postgres" || url.hash || !url.password) {
    throw new Error("The database URL does not match the selected project or is not a direct/session-pooler connection.");
  }
  return {
    ref, environment, origin: `https://${ref}.supabase.co`, host: url.hostname, user,
    password: decodeURIComponent(url.password), ca: env[`${prefix}_SSL_ROOT_CERT`] || "system",
  };
}

export function runSql(target, sql, options = {}) {
  const result = spawnSync("psql", ["-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", "-f", "-"], {
    input: "set standard_conforming_strings=on;\n" + sql,
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^PG/i.test(key))),
      PGHOST: target.host, PGPORT: "5432", PGUSER: target.user, PGDATABASE: "postgres",
      PGPASSWORD: target.password, PGSSLMODE: "verify-full", PGSSLROOTCERT: target.ca,
      PGCONNECT_TIMEOUT: "12", PGCLIENTENCODING: "UTF8",
    },
    encoding: "utf8",
    timeout: options.timeout ?? 60_000,
  });
  if (result.error || result.status !== 0) {
    const safeDetails = result.stderr?.split(/\r?\n/).filter((line) => /ERROR:|FATAL:/.test(line))
      .map((line) => line.replace(/^psql:.*?: (ERROR:|FATAL:)/, "$1")).join(" ").slice(0, 220);
    throw new Error(`Hosted SQL did not complete. ${safeDetails || "Check psql, TLS, credentials and connectivity."}`);
  }
  return result.stdout.trim();
}

export function assertTarget(target) {
  const expected = `${target.ref}:${target.environment}`;
  if (runSql(target, "select project_ref || ':' || environment from private.database_environment;") !== expected) {
    throw new Error("Database environment marker is missing or does not match the explicitly selected project.");
  }
}
