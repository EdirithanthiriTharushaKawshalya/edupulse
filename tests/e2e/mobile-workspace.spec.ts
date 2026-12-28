import { expect, test } from "@playwright/test";

const mobile = "http://localhost:3301";
const group = "f59fc611-0057-4cf6-8fcd-f1a150f10531";
const item = "f59fc611-0057-4cf6-8fcd-f1a150f10532";
const openPaper = "f59fc611-0057-4cf6-8fcd-f1a150f10533";
const closingPaper = "f59fc611-0057-4cf6-8fcd-f1a150f10534";
const futureDeadline = "2026-12-28T10:32:00+05:30";
const date = "2026-12-28T10:30:00+05:30";

test("student mobile workspace uses the versioned API and renders paper feedback", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: new Date(date) });
  let stored = false;
  await page.route("**/api/v1/student/session", (route) => route.fulfill({ json: { accessToken: "synthetic-test-token" } }));
  await page.route("**/api/v1/student/dashboard", (route) => route.fulfill({
    json: { role: "student", records: [] },
  }));
  await page.route("**/api/v1/student/workspace", async (route) => {
    const request = route.request();
    expect(request.headers().authorization).toBe("Bearer synthetic-test-token");
    const command = request.postDataJSON();
    switch (command.action) {
      case "paperGroups":
        return route.fulfill({ json: [{ id: group, title: "Algebra", batch: "Synthetic Grade 11" }] });
      case "papers":
        expect(command.group).toBe(group);
        return route.fulfill({ json: { items: [{
          id: item, title: "Equations", batch: "Synthetic Grade 11", lesson_group_id: group, instructions: "Show your working.",
          deadline: date, late_until: date, can_submit: false, accepted: date, eligibility: "ON_TIME",
          score_hundredths: 450, available_hundredths: 500, released_at: date, feedback: "Check your signs.",
        }, {
          id: openPaper, title: "Open practice paper", batch: "Synthetic Grade 11", lesson_group_id: group,
          deadline: futureDeadline, late_until: futureDeadline, can_submit: true, accepted: null, eligibility: null,
          score_hundredths: null, available_hundredths: null, released_at: null, feedback: null,
        }, {
          id: closingPaper, title: "Closing soon paper", batch: "Synthetic Grade 11", lesson_group_id: group,
          deadline: futureDeadline, late_until: "2026-12-29T10:32:00+05:30", can_submit: true, accepted: null,
          eligibility: null, score_hundredths: null, available_hundredths: null, released_at: null, feedback: null,
        }], uploadStates: { [item]: "FINALIZED", [openPaper]: stored ? "PENDING_VERIFICATION" : "OPEN", [closingPaper]: "OPEN" } } });
      case "classes":
        return route.fulfill({ json: [{ id: item, title: "Revision class", batch: "Synthetic Grade 11",
          starts_at: date, state: "UPCOMING", meeting_url: "https://zoom.us/j/123456" }] });
      case "inbox":
        return route.fulfill({ json: [{ id: item, code: "RESULT_RELEASED", createdAt: date, readAt: null }] });
      case "seen":
        expect(command.id).toBe(item);
        return route.fulfill({ status: 204 });
      default:
        return route.fulfill({ status: 404 });
    }
  });

  const uploadUrl = `https://storage.example.test/storage/v1/object/upload/sign/edu-quarantine/${openPaper}.pdf?token=synthetic`;
  await page.route("**/api/v1/student/submission-intents?*", (route) => {
    expect(new URL(route.request().url()).searchParams.get("assignment")).toBe(openPaper);
    return route.fulfill({ json: { assetId: openPaper, uploadUrl, state: "QUARANTINE" } });
  });
  await page.route(uploadUrl, (route) => {
    expect(route.request().method()).toBe("PUT");
    stored = true;
    return route.fulfill({ status: 200 });
  });

  await page.goto(`${mobile}/dashboard/`);
  await page.getByLabel("Account email").fill("student@example.test");
  await page.getByLabel("Password").fill("synthetic-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const navigation = page.getByRole("navigation", { name: "Student workspace" });
  await navigation.getByRole("button", { name: "Papers" }).click();
  await page.getByRole("button", { name: /Algebra/ }).click();
  await expect(page.getByText("Released mark: 4.5 / 5")).toBeVisible();
  await expect(page.getByText("Check your signs.")).toBeVisible();
  const openCard = page.locator("article").filter({ has: page.getByRole("heading", { name: "Open practice paper" }) });
  const closingCard = page.locator("article").filter({ has: page.getByRole("heading", { name: "Closing soon paper" }) });
  const upload = openCard.getByRole("button", { name: "Upload PDF", exact: true });
  await expect(upload).toHaveCount(1);
  await expect(upload).toBeDisabled();
  const chooseFile = page.waitForEvent("filechooser");
  await openCard.getByRole("button", { name: "Choose PDF" }).click();
  await (await chooseFile).setFiles({ name: "synthetic-answer.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF") });
  await expect(page.getByText("synthetic-answer.pdf")).toBeVisible();
  await expect(upload).toBeEnabled();
  await upload.click();
  await expect(page.getByRole("status").filter({ hasText: "Awaiting verification" })).toBeVisible();
  await expect(upload).toHaveCount(0);
  await expect(openCard.getByRole("button", { name: "Choose PDF" })).toHaveCount(0);
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText(/PDF uploaded.*Awaiting verification/)).toBeVisible();
  await expect(upload).toHaveCount(0);
  await expect(closingCard.getByRole("button", { name: "Choose PDF" })).toBeVisible();
  await page.clock.fastForward(120_000);
  await expect(closingCard.getByText("The submission deadline has passed.")).toBeVisible();
  await expect(closingCard.getByRole("button", { name: "Choose PDF" })).toHaveCount(0);
  await navigation.getByRole("button", { name: "Classes" }).click();
  await expect(page.getByRole("link", { name: "Join Zoom" })).toHaveAttribute("href", "https://zoom.us/j/123456");
  await navigation.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(page.getByText("Your paper result has been released")).toBeVisible();
  const marked = page.waitForResponse((response) => response.status() === 204 && response.url().endsWith("/workspace"));
  await page.getByRole("button", { name: "Mark as read" }).click();
  await marked;
  expect(await page.locator("body").evaluate((body) => body.scrollWidth)).toBeLessThanOrEqual(390);
});

test("personal mobile workspace requests require authorization and an allowed origin", async ({ request }) => {
  const path = "/api/v1/student/workspace";
  const signedOut = await request.post(path, { data: { action: "inbox" }, headers: { Origin: mobile } });
  expect(signedOut.status()).toBe(401);
  expect(signedOut.headers()["cache-control"]).toBe("no-store");
  const blocked = await request.post(path, { data: { action: "inbox" }, headers: { Origin: "https://unapproved.example" } });
  expect(blocked.status()).toBe(403);
});
