import { expect, test } from "@playwright/test";

test("web presents the EduPulse workspace", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Sign in to EduPulse" })).toBeVisible();
});

test("mobile calls the web API across origins at phone width", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://localhost:3301/");
  await page.getByRole("button", { name: "Check connection" }).click();
  await expect(page.getByRole("status")).toHaveText("Connected to EduPulse API v1.");
  expect(await page.locator("body").evaluate((el) => el.scrollWidth))
    .toBeLessThanOrEqual(390);
});

test("status API rejects an origin outside the allowlist", async ({ request }) => {
  const rejected = await request.get("/api/v1/status", {
    headers: { Origin: "https://unapproved.example" },
  });
  expect(rejected.status()).toBe(403);
  expect(rejected.headers()["access-control-allow-origin"]).toBeUndefined();
});

test("mobile offers a retry after a network failure", async ({ page }) => {
  const statusUrl = "**/api/v1/status";
  await page.route(statusUrl, (route) => route.abort());
  await page.goto("http://localhost:3301/");
  const check = page.getByRole("button", { name: "Check connection" });
  await check.click();
  await expect(page.getByRole("status"))
    .toHaveText("Could not reach EduPulse. Check your connection and try again.");
  await page.unroute(statusUrl);
  await check.click();
  await expect(page.getByRole("status")).toHaveText("Connected to EduPulse API v1.");
});

test("unauthenticated clients cannot post payment confirmations", async ({ request }) => {
  const response = await request.post("/api/v1/payments/manual", { data: {} });
  expect(response.status()).toBe(401);
  expect(await response.json()).toEqual({ code: "UNAUTHENTICATED" });
});

test("demo accounts share a sample marking, release and payment workflow", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Open demo workspace" }).click();
  await expect(page.getByText("Demo with synthetic data")).toBeVisible();
  await page.getByRole("button", { name: "Continue as Student", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your study week" })).toBeVisible();
  await page.getByRole("button", { name: "Exams", exact: true }).click();
  await page.getByRole("button", { name: "Submit sample PDF" }).click();
  await expect(page.getByRole("status")).toHaveText("Sample PDF submitted for marking.");

  await page.getByRole("button", { name: "Switch account" }).click();
  await page.getByRole("button", { name: "Continue as Marker", exact: true }).click();
  await page.getByRole("button", { name: "Marking", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Script EP-204" })).toBeVisible();
  await page.getByRole("textbox", { name: /Question 1/ }).fill("1.5");
  await page.getByRole("textbox", { name: /Question 2/ }).fill("3");
  await page.getByRole("button", { name: "Save sample marks" }).click();
  await expect(page.getByRole("status")).toContainText("4.5 of 5");

  await page.getByRole("button", { name: "Switch account" }).click();
  await page.getByRole("button", { name: "Continue as Teacher", exact: true }).click();
  await page.getByRole("button", { name: "Exams", exact: true }).click();
  await page.getByRole("button", { name: "Release result" }).click();
  await page.getByRole("button", { name: "Payments", exact: true }).click();
  await page.getByRole("button", { name: "Confirm sample payment" }).click();
  await expect(page.getByRole("status")).toHaveText("Sample manual payment confirmed.");

  await page.getByRole("button", { name: "Switch account" }).click();
  await page.getByRole("button", { name: "Continue as Student", exact: true }).click();
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(page.getByRole("progressbar", { name: "Algebra and equations" })).toHaveAttribute("value", "90");
  await page.getByRole("button", { name: "Switch account" }).click();
  await page.getByRole("button", { name: "Continue as Technical Administrator" }).click();
  await page.getByRole("button", { name: "Activity", exact: true }).click();
  await expect(page.getByText("Demo result released to the student.")).toBeVisible();
});

test("mobile demo accounts and learning materials work without backend requests", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/v1/**", (route) => route.abort());
  await page.goto("http://localhost:3301/");
  await page.getByRole("link", { name: "Open demo workspace" }).click();
  await expect(page.getByRole("button", { name: /Continue as/ })).toHaveCount(4);
  await page.getByRole("button", { name: "Continue as Student", exact: true }).click();
  await page.getByRole("button", { name: "Learning", exact: true }).click();
  await page.getByText("Solving linear equations", { exact: true }).click();
  await expect(page.getByText(/Keep the equation balanced/)).toBeVisible();
  expect(await page.locator("body").evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(390);
});

test("unauthenticated users cannot load the MCQ attempt endpoint", async ({ request }) => {
  const response = await request.post("/api/v1/student/mcq", {
    data: { action: "load", attemptId: "a0c7483b-87fa-4fd8-9ad6-ca5bd55a68e8" },
  });
  expect(response.status()).toBe(401);
});

test("signed-out users are sent to login from every role dashboard and session page", async ({ request }) => {
  for (const path of ["/dashboard/student", "/dashboard/teacher", "/dashboard/marker", "/dashboard/technical_admin", "/sessions", "/teaching", "/notifications", "/first-login", "/administration/recovery"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toBe("/login");
  }
});

test("web sign-in links to an administrator recovery request", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Get help signing in" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Account email" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Message to the administrator" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send to administrator" })).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
});

test("mobile opens the student sign-in without requiring configured services", async ({ page }) => {
  await page.goto("http://localhost:3301/");
  await page.getByRole("link", { name: "Student sign-in" }).click();
  await expect(page.getByRole("heading", { name: "Student sign-in" })).toBeVisible();
  await expect(page.getByLabel("Account email")).toBeVisible();
});

test("old recovery URLs route to support without exchanging a code", async ({ request }) => {
  const old = await request.get("/reset-password", { maxRedirects: 0 });
  expect(old.status()).toBe(307);
  expect(old.headers().location).toBe("/forgot-password");

  const callback = await request.get("/auth/recovery?code=synthetic-recovery-code", { maxRedirects: 0 });
  expect(callback.status()).toBe(303);
  expect(new URL(callback.headers().location).pathname).toBe("/forgot-password");
  expect(new URL(callback.headers().location).search).toBe("");
  expect(callback.headers()["set-cookie"]).toBeUndefined();
});
