# Reference seed catalogue

syllabus-codes.json records the 284 active stable codes in the original catalogue (PDF pages 6?18), in source order. The seed validator checks matching order, parent codes, textbook and review metadata, nonempty bilingual names, and Sinhala script. A human must compare the label text with the PDF before marking each row verified. The extracted codes are an inventory and are never inserted as placeholders.

After source review, provide a JSON array with fields code, parentCode (null for a topic), sourcePage, order, textbook, en, si, and sourceVerified (true after review). Run npm run seed:validate -- path/to/catalogue.json. Generate seed SQL only after verification, alongside separate controlled-choice data from the remaining catalogue sections. The CLI applies reviewed SQL files lexicographically.

syllabus-review.json is a full 284-row extraction worksheet, including source page, order, and candidate English and Sinhala names. Some Sinhala glyph sequences differ from the rendered PDF. Every row starts with sourceVerified false. Review both names against the visible PDF before changing that value. The worksheet is excluded from the SQL seed path.

After review, node scripts/validate-syllabus.mjs path/to/reviewed.json --sql emits transactional seed SQL. Save its stdout as UTF-8 only after the validator succeeds. Review the generated changes before adding the SQL under seed-data. The edition is versioned and the script refuses an existing edition instead of silently replacing historical translations.
