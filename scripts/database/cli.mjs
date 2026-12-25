import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { cleanDevelopment, seedDevelopment, withDevelopmentLock } from "./dev-seed.mjs";
import { assertTarget, getTarget, runSql, sqlValue } from "./target.mjs";

const options = {
  environment: { type: "string" },
  "confirm-ref": { type: "string" },
  apply: { type: "boolean" },
  catalogue: { type: "string" },
  "controlled-only": { type: "boolean" },
  "confirm-cleanup": { type: "string" },
  "expect-dev-fixtures": { type: "boolean" },
};

const migrations = new URL("../../supabase/migrations/", import.meta.url);

function cli(target, args) {
  if (!process.env.SUPABASE_ACCESS_TOKEN) throw new Error("Set SUPABASE_ACCESS_TOKEN for the hosted Supabase CLI.");
  const entry = fileURLToPath(new URL("../../node_modules/supabase/dist/supabase.js", import.meta.url));
  const result = spawnSync(process.execPath, [entry, "db", "push", `--remote=${target.ref}`, ...args], {
    env: { ...process.env, SUPABASE_DB_PASSWORD: target.password, SUPABASE_TELEMETRY_DISABLED: "1" },
    stdio: "inherit",
  });
  if (result.error || result.status !== 0) throw new Error("Migration did not finish. Review the explicit target and CLI output.");
}

function migrate(target, values) {
  const markerExists = runSql(target, "select to_regclass('private.database_environment') is not null;") === "t";
  if (markerExists) {
    const current = runSql(target, "select project_ref || ':' || environment from private.database_environment;");
    if (current && current !== `${target.ref}:${target.environment}`) throw new Error("Refusing migration against a differently designated project.");
  }
  cli(target, ["--dry-run"]);
  if (!values.apply) return;
  cli(target, ["--yes"]);
  runSql(target, `insert into private.database_environment (project_ref,environment)
    values (${sqlValue(target.ref)},${sqlValue(target.environment)}) on conflict (singleton) do nothing;`);
  assertTarget(target);
  console.log("Hosted migrations applied and target marker verified.");
}

function seedReference(target, options) {
  if (options["controlled-only"] && target.environment !== "development") {
    throw new Error("Production reference initialization requires an approved bilingual catalogue.");
  }
  let catalogueSql = "";
  if (!options["controlled-only"]) {
    const catalogue = options.catalogue ?? "supabase/seed-data/syllabus-approved.json";
    const validator = fileURLToPath(new URL("../validate-syllabus.mjs", import.meta.url));
    const rendered = spawnSync(process.execPath, [validator, catalogue, "--sql"], { encoding: "utf8", maxBuffer: 2_000_000 });
    if (rendered.status !== 0 || !rendered.stdout?.startsWith("begin;")) {
      throw new Error("Provide the verified bilingual catalogue. The unreviewed worksheet cannot be imported.");
    }
    catalogueSql = rendered.stdout.replace(/^begin;\r?\n/, "").replace(/\r?\ncommit;\s*$/, "");
  }
  assertTarget(target);
  const choices = JSON.parse(readFileSync(new URL("../../supabase/reference/controlled-options.json", import.meta.url), "utf8"));
  const statement = "insert into private.reference_options(category,code,label,source_page) values " + choices
    .map((row) => "(" + [row.category,row.code,row.label,row.page].map(sqlValue).join(",") + ")").join(",\n") +
    " on conflict (category,code) do update set label=excluded.label,source_page=excluded.source_page;";
  runSql(target, `begin;
select pg_advisory_xact_lock(601257131);
do $$ begin if not exists(select 1 from private.database_environment where project_ref=${sqlValue(target.ref)} and environment=${sqlValue(target.environment)}) then raise exception 'Wrong reference seed target'; end if; end $$;
${statement}
${catalogueSql}
commit;`);
  console.log(`Loaded ${choices.length} controlled choices${catalogueSql ? " and the approved bilingual catalogue" : ""}.`);
}

function verify(target, values) {
  assertTarget(target);
  const counts = JSON.parse(runSql(target, `select jsonb_build_object(
    'roles',(select count(*) from private.roles),
    'privateBuckets',(select count(*) from storage.buckets where id in ('edu-documents','edu-quarantine') and not public),
    'topics',(select count(*) from private.syllabus_units u join private.syllabus_versions v on v.id=u.version_id and v.edition='client-v1.2' and v.approved_at is not null),
    'subtopics',(select count(*) from private.syllabus_subtopics s join private.syllabus_units u on u.id=s.unit_id join private.syllabus_versions v on v.id=u.version_id and v.edition='client-v1.2' and v.approved_at is not null),
    'correctTopicTranslations',(select count(*) from private.syllabus_unit_translations t join private.syllabus_units u on u.id=t.unit_id join private.syllabus_versions v on v.id=u.version_id where v.edition='client-v1.2' and v.approved_at is not null),
    'correctSubtopicTranslations',(select count(*) from private.syllabus_subtopic_translations t join private.syllabus_subtopics s on s.id=t.subtopic_id join private.syllabus_units u on u.id=s.unit_id join private.syllabus_versions v on v.id=u.version_id where v.edition='client-v1.2' and v.approved_at is not null),
    'options',(select count(*) from private.reference_options),
    'exposedPrivateTables',(select count(*) from pg_class c join pg_namespace n on c.relnamespace=n.oid where n.nspname='private' and c.relkind='r'
      and (not c.relrowsecurity or has_table_privilege('anon',c.oid,'SELECT') or has_table_privilege('authenticated',c.oid,'SELECT'))),
    'syntheticAccounts',(select count(*) from auth.users where raw_app_meta_data->>'edupulse_seed'='edupulse-dev-v1' or email like '%@edu-demo.example'),
    'syntheticTrackedRows',(select count(*) from private.dev_seed_rows),
    'syntheticBatches',(select count(*) from private.batches where name like 'Demo Grade %'),
    'syntheticObjects',(select count(*) from storage.objects where name like 'edupulse-dev-v1/%')
  );`));
  const versions = readdirSync(migrations).filter((name) => name.endsWith(".sql")).map((name) => name.split("_")[0]);
  const completed = runSql(target,"select version from supabase_migrations.schema_migrations;").split(/\r?\n/);
  const unapplied = versions.filter((version) => !completed.includes(version));
  if (values["expect-dev-fixtures"]) {
    if (target.environment !== "development") throw new Error("Synthetic fixture checks are development-only.");
    const roles = JSON.parse(runSql(target, `select coalesce(jsonb_object_agg(role,count),'{}') from (
      select r.role_code as role, count(*)::integer as count
      from private.user_roles r join auth.users u on u.id=r.user_id
      where u.raw_app_meta_data->>'edupulse_seed'='edupulse-dev-v1'
        and u.raw_app_meta_data->>'edupulse_project'=${sqlValue(target.ref)}
      group by r.role_code
    ) q;`));
    console.log(JSON.stringify({ syntheticRoles: roles }));
    if (roles.technical_admin !== 1 || roles.teacher !== 1 || roles.marker !== 3 || roles.student !== 20 ||
      counts.syntheticBatches !== 2 || counts.syntheticObjects === 0) throw new Error("Development fixture inventory is incomplete.");
  }
  console.log(JSON.stringify({ environment: target.environment, projectRef: target.ref, ...counts, unapplied }, null, 2));
  if (counts.roles !== 4 || counts.privateBuckets !== 2 || counts.exposedPrivateTables !== 0 ||
      counts.topics !== 57 || counts.subtopics !== 227 || counts.correctTopicTranslations !== 114 || counts.correctSubtopicTranslations !== 454 ||
      counts.options === 0 || unapplied.length ||
      (target.environment === "production" && (counts.syntheticAccounts || counts.syntheticTrackedRows || counts.syntheticBatches || counts.syntheticObjects))) {
    throw new Error("Database verification is incomplete or found a failed integrity check.");
  }
}

try {
  const [, , command, ...args] = process.argv;
  const { values } = parseArgs({ options, args });
  if (!["migrate", "seed-reference", "seed-dev", "verify", "clean-dev"].includes(command)) throw new Error("Choose a supported database command.");
  const target = getTarget(process.env, {
    environment: values.environment,
    confirmRef: values["confirm-ref"],
    devOnly: command === "seed-dev" || command === "clean-dev",
    write: command !== "verify" && (command !== "migrate" || values.apply),
  });
  if (command === "migrate") migrate(target, values);
  else if (command === "seed-reference") seedReference(target, values);
  else if (command === "seed-dev") await withDevelopmentLock(target, () => seedDevelopment(target, process.env));
  else if (command === "verify") verify(target, values);
  else {
    if (values["confirm-cleanup"] !== `delete-${target.ref}`) throw new Error(`Cleanup requires --confirm-cleanup=delete-${target.ref}.`);
    await withDevelopmentLock(target, () => cleanDevelopment(target, process.env));
  }
} catch (error) {
  console.error(error instanceof URIError || error instanceof TypeError
    ? "Database command failed. Check hosted credential formats and the configured target."
    : error.message);
  process.exitCode = 1;
}
