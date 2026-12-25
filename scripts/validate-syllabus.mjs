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
    const version = `(select id from private.syllabus_versions where edition = ${edition})`;
    const unit = (code) => `(select id from private.syllabus_units where version_id = ${version} and code = ${quote(code)})`;
    const statements = [
      "begin;",
      "set local standard_conforming_strings = on;",
      `insert into private.syllabus_versions (edition, approved_at) values (${edition}, now());`,
    ];
    for (const row of catalogue.filter((entry) => !entry.parentCode)) {
      statements.push(`insert into private.syllabus_units (version_id, code, grade, display_order, source_page, textbook) values (${version}, ${quote(row.code)}, ${Number(row.code.slice(1, 3))}, ${row.order}, ${row.sourcePage}, ${quote(row.textbook)});`);
      statements.push(`insert into private.syllabus_unit_translations (unit_id, language, name) values (${unit(row.code)}, 'en', ${quote(row.en)}), (${unit(row.code)}, 'si', ${quote(row.si)});`);
    }
    for (const row of catalogue.filter((entry) => entry.parentCode)) {
      const parent = unit(row.parentCode);
      const subtopic = `(select id from private.syllabus_subtopics where unit_id = ${parent} and code = ${quote(row.code)})`;
      statements.push(`insert into private.syllabus_subtopics (unit_id, code, display_order, source_page, textbook) values (${parent}, ${quote(row.code)}, ${row.order}, ${row.sourcePage}, ${quote(row.textbook)});`);
      statements.push(`insert into private.syllabus_subtopic_translations (subtopic_id, language, name) values (${subtopic}, 'en', ${quote(row.en)}), (${subtopic}, 'si', ${quote(row.si)});`);
    }
    console.log([...statements, "commit;"].join("\n"));
  } else {
    console.log(`Validated ${catalogue.length} reviewed bilingual catalogue records.`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Catalogue validation failed.");
  process.exitCode = 1;
}
