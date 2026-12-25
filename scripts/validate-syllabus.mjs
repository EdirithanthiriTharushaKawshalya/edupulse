import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";

const source = JSON.parse(
  readFileSync(new URL("../supabase/seed-data/syllabus-codes.json", import.meta.url), "utf8"),
);

const catalogueSchema = z.array(z.strictObject({
  code: z.string(),
  parentCode: z.string().nullable(),
  sourcePage: z.number().int(),
  order: z.number().int().positive(),
  textbook: z.string().trim().regex(/^G(?:10|11) Part (?:I|II|III)$/),
  en: z.string().trim().min(1),
  si: z.string().trim().regex(/\p{Script=Sinhala}/u),
  sourceVerified: z.literal(true),
})).length(source.length);

const path = process.argv[2];
const emitSql = process.argv[3] === "--sql";
if (!path) {
  console.error("Provide the manually verified catalogue JSON path.");
  process.exit(1);
}

try {
  const catalogue = catalogueSchema.parse(JSON.parse(readFileSync(path, "utf8")));
  for (const [index, row] of catalogue.entries()) {
    const expected = source[index];
    const parent = expected.code.includes("-S") ? expected.code.split("-S")[0] : null;
    if (row.code !== expected.code || row.parentCode !== parent
      || row.sourcePage !== expected.sourcePage || row.order !== Number(row.code.slice(-2)) || !row.textbook.startsWith(row.code.slice(0, 3))) {
      throw new Error(`Source inventory mismatch at row ${index + 1} (${expected.code}).`);
    }
  }
  if (emitSql) {
    const quote = (value) => "'" + value.replaceAll("'", "''") + "'";
    const edition = "'client-v1.2'";
    const digest = createHash("sha256").update(JSON.stringify(catalogue)).digest("hex");
    function stableId(code) {
      const hash = createHash("sha256").update(`edupulse-syllabus:client-v1.2:${code}`).digest("hex");
      return quote(`${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`);
    }
    const version = `(select id from private.syllabus_versions where edition = ${edition})`;
    const unit = (code) => `(select id from private.syllabus_units where version_id = ${version} and code = ${quote(code)})`;
    const statements = [
      "begin;",
      "set local standard_conforming_strings = on;",
      `insert into private.syllabus_versions (id, edition, approved_at, source_fingerprint) values (${stableId("edition")}, ${edition}, now(), ${quote(digest)}) on conflict (edition) do nothing;`,
      `do $$ begin if not exists (select 1 from private.syllabus_versions where edition=${edition} and source_fingerprint=${quote(digest)}) then raise exception 'Existing syllabus edition differs from the approved source'; end if; end $$;`,
    ];
    for (const row of catalogue.filter((entry) => !entry.parentCode)) {
      statements.push(`insert into private.syllabus_units (id, version_id, code, grade, display_order, source_page, textbook) values (${stableId(row.code)}, ${version}, ${quote(row.code)}, ${Number(row.code.slice(1, 3))}, ${row.order}, ${row.sourcePage}, ${quote(row.textbook)}) on conflict (id) do nothing;`);
      statements.push(`insert into private.syllabus_unit_translations (unit_id, language, name) values (${unit(row.code)}, 'en', ${quote(row.en)}), (${unit(row.code)}, 'si', ${quote(row.si)}) on conflict do nothing;`);
    }
    for (const row of catalogue.filter((entry) => entry.parentCode)) {
      const parent = unit(row.parentCode);
      const subtopic = `(select id from private.syllabus_subtopics where unit_id = ${parent} and code = ${quote(row.code)})`;
      statements.push(`insert into private.syllabus_subtopics (id, unit_id, code, display_order, source_page, textbook) values (${stableId(row.code)}, ${parent}, ${quote(row.code)}, ${row.order}, ${row.sourcePage}, ${quote(row.textbook)}) on conflict (id) do nothing;`);
      statements.push(`insert into private.syllabus_subtopic_translations (subtopic_id, language, name) values (${subtopic}, 'en', ${quote(row.en)}), (${subtopic}, 'si', ${quote(row.si)}) on conflict do nothing;`);
    }
    console.log([...statements, "commit;"].join("\n"));
  } else {
    console.log(`Validated ${catalogue.length} reviewed bilingual catalogue records.`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Catalogue validation failed.");
  process.exitCode = 1;
}
