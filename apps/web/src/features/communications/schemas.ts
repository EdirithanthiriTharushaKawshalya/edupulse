import { z } from "zod";

export const teacherAnnouncementWorkspace = z.object({
  batches: z.array(z.object({
    id: z.uuid(), name: z.string(),
    students: z.array(z.object({ id: z.uuid(), email: z.string().nullable() })),
  })),
  sent: z.array(z.object({
    id: z.uuid(), title: z.string(), body: z.string(), batch: z.string(),
    student: z.string().nullable(), recipients: z.number().int(),
    createdAt: z.iso.datetime({ offset: true }),
  })),
});

export type SentAnnouncements = z.infer<typeof teacherAnnouncementWorkspace>["sent"];
