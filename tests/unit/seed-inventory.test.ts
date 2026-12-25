import { expect, test } from "vitest";
import codes from "../../supabase/seed-data/syllabus-codes.json";

test("inventory includes the 57 topics and 227 subtopics from source", () => {
  const topics = new Set(codes.filter(({ code }) => !code.includes("-S")).map(({ code }) => code));
  const subtopics = codes.filter(({ code }) => code.includes("-S"));
  expect(topics.size).toBe(57);
  expect(subtopics).toHaveLength(227);
  expect(new Set(codes.map(({ code }) => code)).size).toBe(codes.length);
  for (const { code } of subtopics) {
    expect(topics.has(code.split("-S")[0])).toBe(true);
  }
});
