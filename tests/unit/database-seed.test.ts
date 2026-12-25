import { expect, test } from "vitest";
import { questionDifficulty } from "../../apps/web/src/features/analytics/domain/academic-rules";
import { accountSpecs, buildDemo, fixtureId, samplePdf } from "../../scripts/database/demo-fixtures.mjs";
import { devInsertSql } from "../../scripts/database/dev-seed.mjs";
import { getTarget } from "../../scripts/database/target.mjs";

const ref = "abcdefghijklmnopqrst";
const prod = "zyxwvutsrqponmlkjihg";
const env = {
  SUPABASE_DEV_PROJECT_REF: ref,
  SUPABASE_DEV_DB_URL: `postgresql://postgres:fixture-only@db.${ref}.supabase.co:5432/postgres`,
  SUPABASE_PROD_PROJECT_REF: prod,
  SUPABASE_PROD_DB_URL: `postgresql://postgres:fixture-only@db.${prod}.supabase.co:5432/postgres`,
};

test("hosted mutation requires exact project confirmation and cannot seed production", () => {
  expect(() => getTarget(env, { environment: "development", write: true, confirmRef: prod })).toThrow("approval");
  expect(() => getTarget(env, { environment: "production", write: true, confirmRef: prod, devOnly: true })).toThrow("development-only");
  expect(() => getTarget({ ...env, SUPABASE_DEV_DB_URL: env.SUPABASE_PROD_DB_URL }, {
    environment: "development", write: true, confirmRef: ref,
  })).toThrow("does not match");
  expect(getTarget(env, { environment: "development", write: true, confirmRef: ref }).ref).toBe(ref);
});

test("dataset identities and SQL are stable, and results agree with the marking rows", () => {
  const accounts = Object.fromEntries(accountSpecs.map((account) => [account.key, fixtureId(ref, account.key)]));
  const first = buildDemo(ref, "2026-12-26T06:00:00.000Z", accounts);
  const second = buildDemo(ref, "2026-12-26T06:00:00.000Z", accounts);
  expect(devInsertSql(ref, first.rows)).toBe(devInsertSql(ref, second.rows));
  expect(accountSpecs.filter(({ role }) => role === "student")).toHaveLength(20);
  expect(first.rows.filter(({ table }) => table === "enrollments")).toHaveLength(20);
  expect(first.rows.filter(({ table }) => table === "batches")).toHaveLength(2);
  expect(first.files.some((file) => file.bucket === "edu-quarantine")).toBe(true);

  const marks = first.rows.filter(({ table }) => table === "marking_entries");
  for (const { data: result } of first.rows.filter(({ table }) => table === "result_versions")) {
    const version = first.rows.find(({ table, data }) => table === "submission_versions" && data.assignment_id === result.assignment_id);
    const script = first.rows.find(({ table, data }) => table === "script_assignments" && data.submission_id === version?.data.id);
    const marking = first.rows.find(({ table, data }) => table === "marking_records" && data.script_assignment_id === script?.data.id);
    expect(marking?.data.state).toBe("SUBMITTED");
    const total = marks.filter(({ data }) => data.record_id === marking?.data.id).reduce((sum, row) => sum + Number(row.data.marks_hundredths), 0);
    expect(result.score_hundredths).toBe(total);
  }
});

test("synthetic PDF declares offsets for its own objects, and contains no active link or script", () => {
  const pdf = samplePdf(["Anonymous synthetic script", "2(x + 1) = 18"]);
  const text = pdf.toString("ascii");
  const offset = Number(text.match(/startxref\n(\d+)/)?.[1]);
  expect(text.startsWith("%PDF-1.4")).toBe(true);
  expect(text.slice(offset, offset + 4)).toBe("xref");
  expect(text).not.toMatch(/\/JavaScript|\/EmbeddedFile|\/URI/);
});

test("fixture includes questions with enough actual submitted marks for a difficulty classification", () => {
  const accounts = Object.fromEntries(accountSpecs.map((account) => [account.key, fixtureId(ref, account.key)]));
  const { rows } = buildDemo(ref, "2026-12-26T06:00:00.000Z", accounts);
  const groups = new Map<string, { earned: number; available: number }[]>();
  const submitted = new Set(rows.filter(({ table, data }) =>
    table === "marking_records" && data.state === "SUBMITTED").map(({ data }) => String(data.id)));
  const maxima = new Map(rows.filter(({ table }) => table === "paper_items").map(({ data }) => [String(data.id), Number(data.maximum_hundredths)]));
  for (const { table, data } of rows) {
    if (table !== "marking_entries" || !submitted.has(String(data.record_id))) continue;
    const key = String(data.paper_item_id);
    const scores = groups.get(key) ?? [];
    scores.push({ earned: Number(data.marks_hundredths), available: maxima.get(key)! });
    groups.set(key, scores);
  }
  const labels = new Set([...groups.values()].map(questionDifficulty));
  expect(labels.has("INSUFFICIENT_EVIDENCE")).toBe(true);
  expect([...labels].some((label) => label !== "INSUFFICIENT_EVIDENCE")).toBe(true);
});
