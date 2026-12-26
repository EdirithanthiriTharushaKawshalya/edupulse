import { expect, test } from "vitest";
import { buildCompletedBatchWorkbook } from "../../apps/web/src/features/batches/server/completed-batch-workbook";

test("writes an Excel workbook for a completed batch with no records", async () => {
  const workbook = await buildCompletedBatchWorkbook({
    name: "Synthetic batch",
    startsOn: "2026-01-01",
    endsOn: "2026-12-01",
    students: [],
    payments: [],
    results: [],
    attendance: [],
    packages: [],
  });
  expect(workbook.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 3, 4]));
  expect(workbook.includes(Buffer.from("xl/workbook.xml"))).toBe(true);
});
