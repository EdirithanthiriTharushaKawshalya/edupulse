import { expect, test, vi } from "vitest";
import { confirmManualPayment } from "../../apps/web/src/features/payments/server/confirm-manual-payment";

const teacher = { id: "teacher-account", role: "teacher" };
const request = {
  obligationId: "f2b8d97e-f762-4300-8f5b-f944e8a17127",
  requestId: "a0c7483b-87fa-4fd8-9ad6-ca5bd55a68e8",
  amountInCents: 250_000,
  paidOn: "2026-12-25",
  reference: "  receipt  ",
};

test("passes a fixed-currency manual payment and trusted teacher identity to the transactional store", async () => {
  const persist = vi.fn().mockResolvedValue({ paymentId: "payment" });
  await expect(confirmManualPayment(teacher, request, { confirmManualPayment: persist }))
    .resolves.toEqual({ paymentId: "payment" });
  expect(persist).toHaveBeenCalledWith({
    ...request, reference: "receipt", source: "MANUAL", currency: "LKR", teacherId: teacher.id,
  });
});

test.each([
  { ...request, source: "PAYHERE" },
  { ...request, teacherId: "someone-else" },
  { ...request, amountInCents: 2500.25 },
  { ...request, paidOn: "2026-02-30" },
])("rejects invalid payment confirmation before touching persistence", async (invalid) => {
  const persist = vi.fn();
  await expect(confirmManualPayment(teacher, invalid, { confirmManualPayment: persist })).rejects.toThrow();
  expect(persist).not.toHaveBeenCalled();
});

test("rejects non-teacher payment confirmation before touching persistence", async () => {
  const persist = vi.fn();
  await expect(confirmManualPayment({ ...teacher, role: "student" }, request, { confirmManualPayment: persist }))
    .rejects.toThrow("Teacher authorization");
  expect(persist).not.toHaveBeenCalled();
});
