import { readFile } from "node:fs/promises";
import { expect, test, type Locator } from "@playwright/test";

const ref = process.env.EDUPULSE_HOSTED_AUTH_TEST_REF;
const approved = Boolean(ref && /^[a-z]{20}$/.test(ref)
  && ref === process.env.SUPABASE_DEV_PROJECT_REF && ref !== process.env.SUPABASE_PROD_PROJECT_REF);

const folder = `.local-tools/edupulse-seed`;
const identities = [
  { key: "student-01", dashboard: "student", otp: false },
  { key: "teacher", dashboard: "teacher", otp: true },
  { key: "marker-1", dashboard: "marker", otp: true },
  { key: "administrator", dashboard: "technical_admin", otp: true },
] as const;

async function credentials(key: typeof identities[number]["key"]) {
  if (!approved) throw new Error("An explicit hosted development target is required.");
  const manifest = JSON.parse(await readFile(`${folder}/${ref}.json`, "utf8"));
  const account = manifest.accounts?.[key];
  if (manifest.projectRef !== ref || manifest.seedTag !== "edupulse-dev-v1" ||
      account?.email !== `${key}@edu-demo.example` || typeof account.password !== "string" ||
      !/^[a-f0-9-]{36}$/i.test(account.id ?? "")) throw new Error("Synthetic credential inventory could not be verified.");
  return account as { email: string; password: string; id: string };
}

// Pass fixture secrets directly to the DOM without including them in locator action logs.
async function enterSecret(locator: Locator, value: string) {
  await locator.evaluate((node, secret) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(node, secret);
    node.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
}

test.use({ trace: "off", video: "off", screenshot: "off" });

test.describe("authorized hosted synthetic Auth", () => {
  test.skip(!approved, "Requires an explicitly selected hosted development project and its local seed manifest.");

  for (const entry of identities) {
    test(`${entry.dashboard} signs in, opens its dashboard and signs out`, async ({ page }) => {
      const account = await credentials(entry.key);
      await page.goto("/login");
      await page.getByLabel("Account email").fill(account.email);
      await enterSecret(page.getByLabel("Password", { exact: true }), account.password);
      const started = Date.now();
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      if (entry.otp) {
        await expect(page).toHaveURL(new RegExp(`/(verify-email|dashboard/${entry.dashboard})$`));
      }
      if (entry.otp && new URL(page.url()).pathname === "/verify-email") {
        let code: string | undefined;
        await expect.poll(async () => {
          try {
            const delivery = JSON.parse(await readFile(`${folder}/otp/${ref}/${account.id}.json`, "utf8"));
            if (delivery.email === account.email && delivery.expiresAt >= started + 540000
              && /^\d{6}$/.test(delivery.code)) code = delivery.code;
          } catch {}
          return Boolean(code);
        }).toBe(true);
        await enterSecret(page.getByLabel("Verification code"), code!);
        await page.getByRole("button", { name: "Verify code" }).click();
      }
      await expect(page).toHaveURL(new RegExp(`/dashboard/${entry.dashboard}$`));
      if (entry.dashboard === "student" || entry.dashboard === "teacher") {
        const sidebar = page.getByRole("navigation", { name: "Workspace" });
        const originalSidebar = await sidebar.elementHandle();
        const destinations = [
          ["Notifications", "Notifications"],
          ["Messages", "Messages"],
          ["Sessions", "Active sessions"],
          ["Recordings", "Class recordings"],
          ...(entry.dashboard === "teacher" ? [["Batches", "Batches"], ["Zoom", "Zoom"], ["Payments", "Payments"]] : []),
        ];
        for (const [label, heading] of destinations) {
          const link = sidebar.getByRole("link", { name: label });
          await link.click();
          await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
          await expect(link).toHaveAttribute("aria-current", "page");
          expect(await sidebar.evaluate((current, original) => current === original, originalSidebar)).toBe(true);
        }
        if (entry.dashboard === "teacher") {
          const paymentViews = page.getByRole("navigation", { name: "Payment views" });
          await paymentViews.getByRole("link", { name: "History" }).click();
          await expect(page).toHaveURL(/\/payments\?view=history$/);
          await expect(sidebar.getByRole("link", { name: "Payments" })).toHaveAttribute("aria-current", "page");
        }
        if (entry.dashboard === "teacher") {
          await sidebar.getByRole("link", { name: "Recordings" }).click();
          const search = page.getByRole("search", { name: "Class recordings" });
          const batch = search.getByRole("combobox", { name: "Batch" });
          await batch.selectOption({ index: 1 });
          await search.getByRole("searchbox").fill("synthetic recording");
          await search.getByRole("button", { name: "Search" }).click();
          await expect(page).toHaveURL(/q=synthetic/);
          await search.getByRole("link", { name: "Clear" }).click();
          await expect(search.getByRole("searchbox")).toHaveValue("");
          await expect(batch).toHaveValue("");
        }
        await sidebar.getByRole("link", { name: "Video library" }).click();
        const videoViews = page.getByRole("navigation", { name: "Video library views" });
        await expect(videoViews.getByRole("link", { name: "Video lessons" })).toHaveAttribute("aria-current", "page");
        await videoViews.getByRole("link", { name: "Public videos" }).click();
        await expect(videoViews.getByRole("link", { name: "Public videos" })).toHaveAttribute("aria-current", "page");
        const videoSearch = page.getByRole("search", { name: "Video library" });
        await videoSearch.getByRole("searchbox").fill("synthetic video search");
        await videoSearch.getByRole("button", { name: "Search" }).click();
        await expect(page).toHaveURL(/\/videos\?view=public&q=synthetic\+video\+search$/);
        await expect(page.getByText("No public videos are available for this view.")).toBeVisible();
        await sidebar.getByRole("link", { name: "Overview" }).click();
        await expect(page).toHaveURL(new RegExp(`/dashboard/${entry.dashboard}$`));
        if (entry.dashboard === "teacher") {
          await expect(page.getByRole("heading", { name: "Outstanding payments" })).toHaveCount(0);
        }
        if (entry.dashboard === "student") {
          await page.setViewportSize({ width: 390, height: 700 });
          const menu = page.getByRole("button", { name: "Open navigation" });
          const drawer = page.getByRole("dialog", { name: "Workspace" });
          await menu.click();
          await expect(drawer.getByRole("button", { name: "Close navigation" })).toBeFocused();
          await page.keyboard.press("Escape");
          await expect(menu).toBeFocused();
          await menu.click();
          await drawer.getByRole("link", { name: "Notifications" }).click();
          await expect(page.getByRole("heading", { level: 1, name: "Notifications" })).toBeVisible();
          await expect(drawer).toBeHidden();
          expect(await page.locator("body").evaluate((body) => body.scrollWidth)).toBeLessThanOrEqual(390);
          await page.setViewportSize({ width: 1440, height: 900 });
        }
      }
      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(page).toHaveURL(/\/login$/);
      await page.goto(`/dashboard/${entry.dashboard}`);
      await expect(page).toHaveURL(/\/login$/);
    });
  }

  test("mobile student authenticates, loads its batch and signs out", async ({ page }) => {
    const account = await credentials("student-01");
    await page.goto("http://localhost:3301/dashboard/");
    await page.getByLabel("Account email").fill(account.email);
    await enterSecret(page.getByLabel("Password", { exact: true }), account.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Demo Grade 10 Mathematics English" })).toBeVisible();
    await page.getByRole("navigation", { name: "Student workspace" }).getByRole("button", { name: "More" }).click();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Student sign-in" })).toBeVisible();
  });
});
