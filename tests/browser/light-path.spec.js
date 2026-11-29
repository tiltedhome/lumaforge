import { test, expect } from "@playwright/test";

test("light path opens the sidewall example without replacing an older saved lamp", async ({
  page,
}, info) => {
  test.skip(
    !["desktop-chromium", "mobile-360", "mobile-390"].includes(
      info.project.name,
    ),
    "Desktop and touch inspection",
  );
  await page.addInitScript(() => {
    if (!localStorage.getItem("lumaforge-project")) {
      localStorage.setItem(
        "lumaforge-project",
        JSON.stringify({ version: 1, pattern: { id: "harmonic-bloom" } }),
      );
    }
  });
  await page.goto("./?example=radial-fan&inspect=path");
  const dialog = page.locator("#dialog");
  await expect(
    dialog.getByRole("heading", { name: "Light path", exact: true }),
  ).toBeVisible();
  const report = dialog.locator(".path-inspector");
  await expect(report).toHaveAttribute("data-mode", "side");
  await expect(report).toHaveAttribute("data-transmitted", /^[1-9]\d*$/);
  await expect(
    report.getByRole("img", {
      name: "Wall-mounted lamp optical cross-section",
    }),
  ).toBeVisible();
  await dialog.locator("#close").click();
  await expect(page.locator("h1")).toHaveText("Radial fan");
  await expect(page.locator("#exit-mode")).toHaveText("SIDEWALL EXIT");
  await page.locator("#led").click();
  await page.locator("#light-path").click();
  await expect(report).toHaveAttribute("data-transmitted", "0");
  await dialog.locator("#close").click();
  await page.goto("./");
  await expect(page.locator("#exit-mode")).toHaveText("REAR EXIT");
  await expect(page.locator("#led")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("h1")).toHaveText("Harmonic bloom");
  await page.locator("#light-path").click();
  await expect(report).toHaveAttribute("data-mode", "rear");
  await dialog.locator("#close").click();
  await page.locator("#convert-rear").click();
  await expect(page.locator("#light-path")).toBeEnabled();
  await expect(page.locator("#exit-mode")).toHaveText("SIDEWALL EXIT");
  await expect(page.locator("#legacy-exit")).toBeHidden();
  await page.locator("#undo").click();
  await expect(page.locator("#convert-rear")).toBeVisible();
});
