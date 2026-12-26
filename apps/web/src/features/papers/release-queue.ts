import { z } from "zod";

const count = z.number().int().nonnegative();
export const releaseQueueSchema = z.array(z.object({
  id: z.uuid(), title: z.string(), batch: z.string(), closes_at: z.iso.datetime({ offset: true }), closed: z.boolean(),
  lesson: z.string().nullish(),
  ready: count, upload_scan: count, awaiting_marks: count, marked_pdf_scan: count, missing: count, released: count,
  last_released_at: z.iso.datetime({ offset: true }).nullable(),
}));

export function releaseBlockers(item: z.infer<typeof releaseQueueSchema>[number]) {
  return item.upload_scan + item.awaiting_marks + item.marked_pdf_scan;
}
