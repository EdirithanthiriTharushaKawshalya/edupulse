import "server-only";
import { z } from "zod";

const mailConfig = z.object({
  key: z.string().trim().min(1),
  from: z.email(),
});

export async function sendTransactionalEmail(message: {
  to: string;
  subject: string;
  text: string;
  idempotencyKey: string;
}) {
  const config = mailConfig.safeParse({
    key: process.env.RESEND_API_KEY,
    from: process.env.TRANSACTIONAL_EMAIL_FROM,
  });
  if (!config.success) throw Object.assign(new Error("Transactional email is not configured."), { code: "CONFIG_RESEND_EMAIL_INVALID" });
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${config.data.key}`,
      "Content-Type": "application/json",
      "Idempotency-Key": message.idempotencyKey,
    },
    body: JSON.stringify({ from: config.data.from, to: [z.email().parse(message.to)], subject: message.subject, text: message.text }),
    signal: AbortSignal.timeout(10_000),
    redirect: "error",
  });
  if (!response.ok) throw Object.assign(new Error("Transactional email could not be sent."), { status: response.status });
}
