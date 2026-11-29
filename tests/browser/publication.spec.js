import { test, expect } from "@playwright/test";

test("an expired release graph refreshes the Pages entry once and loads its worker", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Static hosting recovery fixture",
  );
  const graph = /\/releases\/[0-9a-f]{20}\/src\/studio\.js$/;
  let requests = 0;
  await page.route(graph, async (route) => {
    if (++requests === 1)
      await route.fulfill({ status: 404, body: "expired asset" });
    else await route.continue();
  });
  await page.goto("./?renderer=software");
  if (
    requests === 0 &&
    !(await page.locator("meta[name=lumaforge-build]").count())
  )
    test.skip(true, "Local source-only development server");
  await expect(page).toHaveURL(/refresh-build=/);
  expect(new URL(page.url()).searchParams.get("renderer")).toBe("software");
  await expect(page.locator("#views button")).toHaveCount(4);
  await expect(page.locator("#stage")).not.toHaveClass(/loading/);
  const entry = await page
    .locator("script[type=module][src]")
    .getAttribute("src");
  const fingerprint = await page
    .locator("meta[name=lumaforge-build]")
    .getAttribute("content");
  expect(entry).toContain("/releases/" + fingerprint + "/");
  expect(requests).toBe(2);
});
