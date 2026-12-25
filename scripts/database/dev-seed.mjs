import { closeSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { accountSpecs, buildDemo, seedTag } from "./demo-fixtures.mjs";
import { assertTarget, runSql, sqlValue } from "./target.mjs";

const primaryKeys = new Map(Object.entries({
  user_roles: ["user_id","role_code"], account_setup: ["user_id"], batches: ["id"], batch_staff: ["batch_id","user_id","role_code"],
  course_weeks: ["id"], weekly_papers: ["id"], file_assets: ["id"], paper_documents: ["paper_id","purpose"], paper_items: ["id"],
  paper_item_subtopics: ["item_id","subtopic_id"], paper_optional_groups: ["id"], paper_optional_choices: ["group_id","item_id"], improvement_packages: ["id"], package_versions: ["id"], package_resources: ["id"], package_subtopics: ["version_id","subtopic_id"],
  mcq_questions: ["id"], mcq_options: ["id"], question_subtopics: ["question_id","subtopic_id"], zoom_classes: ["id"], enrollments: ["id"],
  payment_obligations: ["id"], payment_records: ["id"], student_paper_assignments: ["id"], submission_versions: ["id"],
  script_assignments: ["id"], marking_records: ["id"], marking_entries: ["record_id","paper_item_id"], result_versions: ["id"],
  attendance_records: ["class_id","enrollment_id"], notifications: ["id"], attention_alerts: ["id"], package_assignments: ["id"],
  mcq_attempts: ["id"], mcq_attempt_questions: ["attempt_id","question_id"], mcq_attempt_options: ["attempt_id","question_id","option_id"],
  mcq_attempt_answers: ["attempt_id","question_id"], package_stage_progress: ["assignment_id","stage_code"],
}));

function rowKey(table, data) {
  const fields = primaryKeys.get(table);
  if (!fields || fields.some((name) => typeof data[name] !== "string")) throw new Error("Unrecognised development seed row.");
  return Object.fromEntries(fields.map((name) => [name, data[name]]));
}

export function devInsertSql(ref, rows) {
  const project = sqlValue(ref);
  const statements = [
    "begin;",
    "select pg_advisory_xact_lock(601257130);",
    `do $$ begin if not exists (select 1 from private.database_environment where project_ref=${project} and environment='development') then raise exception 'Wrong database environment'; end if; end $$;`,
  ];
  for (const { table, data } of rows) {
    const pk = rowKey(table, data);
    const identifier = `private.${table}`;
    if (Object.keys(data).some((column) => !/^[a-z_][a-z0-9_]*$/.test(column))) throw new Error("Invalid seed column.");
    const match = Object.entries(pk).map(([column, value]) => `${column}=${sqlValue(value)}`).join(" and ");
    const owner = `project_ref=${project} and table_name=${sqlValue(table)} and row_key=${sqlValue(JSON.stringify(pk))}::jsonb`;
    statements.push(
      `do $dev$ begin if exists (select 1 from ${identifier} where ${match}) and not exists (select 1 from private.dev_seed_rows where ${owner}) then raise exception 'Existing unowned seed key'; end if; end $dev$;`,
      `with inserted as (insert into ${identifier}(${Object.keys(data).join(",")}) values(${Object.values(data).map(sqlValue).join(",")}) on conflict (${Object.keys(pk).join(",")}) do nothing returning 1) insert into private.dev_seed_rows(project_ref,table_name,row_key) select ${project},${sqlValue(table)},${sqlValue(JSON.stringify(pk))}::jsonb from inserted on conflict do nothing;`,
    );
  }
  return [...statements, "commit;"].join("\n");
}

function demoClient(target, env) {
  if (target.environment !== "development") throw new Error("Synthetic operations cannot target production.");
  assertTarget(target);
  if (!env.SUPABASE_DEV_SECRET_KEY?.startsWith("sb_secret_")) throw new Error("Set the server-only SUPABASE_DEV_SECRET_KEY for this development project.");
  return createClient(target.origin, env.SUPABASE_DEV_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function usersByEmail(client) {
  const index = new Map();
  for (let page = 1; page <= 100; page++) {
    const response = await client.auth.admin.listUsers({ page, perPage: 100 });
    if (response.error) throw new Error("Could not verify development Auth inventory with the server key.");
    for (const user of response.data.users) index.set(user.email?.toLowerCase(), user);
    if (response.data.users.length < 100) return index;
  }
  throw new Error("Auth inventory exceeds the safe development seed scan limit.");
}

function owned(user, email, ref) {
  return user.email === email && user.app_metadata?.edupulse_seed === seedTag && user.app_metadata?.edupulse_project === ref;
}

function manifestPath(ref) {
  return `.local-tools/edupulse-seed/${ref}.json`;
}

function getManifest(ref) {
  try {
    const value = JSON.parse(readFileSync(manifestPath(ref), "utf8"));
    if (value.projectRef !== ref || value.seedTag !== seedTag || !Number.isFinite(Date.parse(value.anchor))) throw Error();
    return value;
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw new Error("The local development credential manifest is invalid or mismatched.");
  }
}

function storeManifest(ref, data) {
  mkdirSync(".local-tools/edupulse-seed", { recursive: true, mode: 0o700 });
  const path = manifestPath(ref);
  const pending = path + ".pending";
  writeFileSync(pending, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
  renameSync(pending, path);
}

export async function withDevelopmentLock(target, run) {
  mkdirSync(".local-tools/edupulse-seed", { recursive: true, mode: 0o700 });
  const lock = manifestPath(target.ref) + ".lock";
  let descriptor;
  try {
    descriptor = openSync(lock, "wx", 0o600);
  } catch (error) {
    if (error.code === "EEXIST") throw new Error("A seed or cleanup lock exists. Check that no seed process is running before clearing a stale lock.");
    throw error;
  }
  try {
    return await run();
  } finally {
    closeSync(descriptor);
    unlinkSync(lock);
  }
}

export async function seedDevelopment(target, env) {
  const client = demoClient(target, env);
  const existing = await usersByEmail(client);
  let manifest = getManifest(target.ref);
  for (const spec of accountSpecs) {
    const user = existing.get(spec.email);
    if (user && (!owned(user, spec.email, target.ref) || !manifest?.accounts?.[spec.key]?.password ||
        (manifest.accounts[spec.key].id && manifest.accounts[spec.key].id !== user.id))) {
      throw new Error(`Refusing to adopt or reset an existing Auth account: ${spec.email}`);
    }
  }
  if (!manifest) {
    const anchor = new Date();
    anchor.setUTCHours(6, 0, 0, 0);
    manifest = { projectRef: target.ref, seedTag, anchor: anchor.toISOString(), accounts: {} };
  }
  for (const spec of accountSpecs) {
    const account = manifest.accounts[spec.key] ?? { role: spec.role, email: spec.email, password: `Aa7!${randomBytes(24).toString("base64url")}` };
    manifest.accounts[spec.key] = account;
    storeManifest(target.ref, manifest);
    const prior = existing.get(spec.email);
    if (prior) account.id = prior.id;
    else {
      const result = await client.auth.admin.createUser({
        email: spec.email, password: account.password, email_confirm: true,
        app_metadata: { edupulse_seed: seedTag, edupulse_project: target.ref },
        user_metadata: { name: spec.name },
      });
      if (result.error || !result.data.user || !owned(result.data.user, spec.email, target.ref)) {
        throw new Error(`Auth creation failed for ${spec.email}. The saved manifest supports a safe retry.`);
      }
      account.id = result.data.user.id;
    }
    storeManifest(target.ref, manifest);
  }

  const ids = Object.fromEntries(Object.entries(manifest.accounts).map(([name, account]) => [name, account.id]));
  const mapping = JSON.parse(runSql(target, `select coalesce(jsonb_object_agg(grade,subtopic_id), '{}') from (
    select distinct on (u.grade) u.grade,s.id as subtopic_id
    from private.syllabus_versions v join private.syllabus_units u on u.version_id=v.id
    join private.syllabus_subtopics s on s.unit_id=u.id join private.syllabus_subtopic_translations tr on tr.subtopic_id=s.id
    where v.edition='client-v1.2' and v.approved_at is not null and tr.language='en'
      and tr.name ilike '%equation%'
    order by u.grade, u.display_order, s.display_order
  ) q;`));
  const subtopics = new Map(Object.entries(mapping).map(([grade, id]) => [Number(grade), id]));
  const fixture = buildDemo(target.ref, manifest.anchor, ids, subtopics);
  for (const file of fixture.files) {
    const result = await client.storage.from(file.bucket).upload(file.path, file.bytes, { contentType: "application/pdf", upsert: false });
    if (result.error) {
      const previous = await client.storage.from(file.bucket).download(file.path);
      if (previous.error || !Buffer.from(await previous.data.arrayBuffer()).equals(file.bytes)) {
        throw new Error("A synthetic PDF could not be uploaded, or its path contains different bytes. No existing file was overwritten.");
      }
    }
  }
  runSql(target, devInsertSql(target.ref, fixture.rows), { timeout: 120_000 });
  console.log(`Development seed ready: ${accountSpecs.length} Auth accounts, ${fixture.files.length} synthetic PDFs. Credentials: ${manifestPath(target.ref)}`);
  if (subtopics.size < 2) console.log("Some academic mappings are unavailable pending approved bilingual reference import.");
}

export async function cleanDevelopment(target, env) {
  const client = demoClient(target, env);
  const manifest = getManifest(target.ref);
  if (!manifest) throw new Error("Refusing cleanup without the exact local development credential manifest.");
  const users = await usersByEmail(client);
  const ids = {};
  for (const spec of accountSpecs) {
    const user = users.get(spec.email);
    const account = manifest.accounts?.[spec.key];
    if (!/^[a-f0-9-]{36}$/i.test(account?.id ?? "") || (user && (user.id !== account.id || !owned(user, spec.email, target.ref)))) {
      throw new Error("Refusing cleanup because synthetic Auth ownership could not be verified.");
    }
    ids[spec.key] = account.id;
  }
  const ref = sqlValue(target.ref);
  const ownedRows = JSON.parse(runSql(target, `select coalesce(jsonb_agg(jsonb_build_object('table',table_name,'key',row_key) order by seq desc),'[]') from private.dev_seed_rows where project_ref=${ref};`));
  const statements = ["begin;", "select pg_advisory_xact_lock(601257130);",
    `do $$ begin if not exists (select 1 from private.database_environment where project_ref=${ref} and environment='development') then raise exception 'Wrong database environment'; end if; end $$;`];
  const accountIds = accountSpecs.filter((spec) => users.has(spec.email)).map((spec) => sqlValue(ids[spec.key]));
  if (accountIds.length) statements.push(`delete from private.user_sessions where user_id in (${accountIds.join(",")});`);
  for (const row of ownedRows) {
    const pk = rowKey(row.table, row.key);
    const filter = Object.entries(pk).map(([column, value]) => `${column}=${sqlValue(value)}`).join(" and ");
    const ownership = `project_ref=${ref} and table_name=${sqlValue(row.table)} and row_key=${sqlValue(JSON.stringify(pk))}::jsonb`;
    statements.push(`delete from private.${row.table} where ${filter} and exists(select 1 from private.dev_seed_rows where ${ownership});`,
      `delete from private.dev_seed_rows where ${ownership};`);
  }
  const matchedFiles = [];
  for (const file of buildDemo(target.ref, manifest.anchor, ids).files) {
    const found = await client.storage.from(file.bucket).download(file.path);
    if (found.error) {
      if (!["404", "NoSuchKey", "not_found"].includes(String(found.error.statusCode ?? found.error.code))) {
        throw new Error("Storage ownership could not be rechecked. Retain the local manifest before retrying.");
      }
      continue;
    }
    if (!Buffer.from(await found.data.arrayBuffer()).equals(file.bytes)) throw new Error("Refusing to remove a modified or unrelated object.");
    matchedFiles.push(file);
  }
  runSql(target, [...statements, "commit;"].join("\n"), { timeout: 120_000 });
  for (const file of matchedFiles) {
    const removed = await client.storage.from(file.bucket).remove([file.path]);
    if (removed.error) throw new Error("Storage cleanup did not finish. Retain the local manifest for a safe retry.");
  }
  for (const spec of accountSpecs) {
    if (!users.has(spec.email)) continue;
    const result = await client.auth.admin.deleteUser(ids[spec.key]);
    if (result.error) throw new Error("Auth cleanup did not finish. Retain the local manifest for a safe retry.");
  }
  console.log("Removed tracked synthetic records, matching PDFs and owned Auth accounts. The local manifest was retained.");
}
