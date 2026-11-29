import { test, expect } from "@playwright/test";

async function choose(page, name) {
  await page.locator("#browse").click();
  await page
    .locator("#dialog")
    .getByRole("button", { name: new RegExp("^" + name) })
    .click();
  await expect(page.locator("#dialog")).not.toBeVisible();
  if (!(await page.locator("#controls-tabs").isVisible()))
    await page.locator("#sheet").click();
}
async function mask(page) {
  const canvas = page.locator("#target");
  await expect(canvas).toBeVisible();
  return canvas.evaluate((c) => {
    const pixels = c
      .getContext("2d")
      .getImageData(0, 0, c.width, c.height).data;
    let hash = 2166136261,
      open = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i] > 160) {
        open++;
        hash = Math.imul(hash ^ i, 16777619);
      }
    return { hash, open };
  });
}
async function idle(page) {
  await expect(page.locator("#stage")).not.toHaveClass(/loading/);
  await expect(page.locator("#saved")).toHaveText(/Saved/);
}
test("author text, validate equations and combine transformed layers", async ({
  page,
}, info) => {
  await page.goto("./");
  await page
    .locator("#views")
    .getByRole("button", { name: "Pattern", exact: true })
    .click();
  await choose(page, "Stencil lettering");
  await idle(page);
  const old = await mask(page);
  await page.getByLabel("Lamp text").fill("LUM\nLED");
  await page.getByRole("button", { name: "Apply text", exact: true }).click();
  await idle(page);
  const text = await mask(page);
  expect(text.open).toBeGreaterThan(50);
  expect(text.hash).not.toBe(old.hash);
  await info.attach("multiline-stencil", {
    body: await page.locator("#target").screenshot(),
    contentType: "image/png",
  });
  await choose(page, "Polar equation");
  await idle(page);
  const initial = await mask(page);
  await page.getByLabel("Expression", { exact: true }).fill("cos(");
  await page.getByRole("button", { name: "Apply equation" }).click();
  await expect(page.locator("#controls [role=alert]")).toContainText(
    /expression|parenthesis/i,
  );
  expect((await mask(page)).hash).toBe(initial.hash);
  await page.getByLabel("Equation mode").selectOption("implicit");
  await page.getByLabel("Expression", { exact: true }).fill("x*x+y*y<0.46");
  await page.getByRole("button", { name: "Apply equation" }).click();
  await idle(page);
  const disk = await mask(page);
  expect(disk.open).toBeGreaterThan(text.open);
  expect(disk.hash).not.toBe(initial.hash);
  await page.getByText("Layer stack", { exact: true }).click();
  await page.getByRole("button", { name: "Add layer", exact: true }).click();
  await page.getByLabel("Layer pattern").selectOption("spirograph");
  await page
    .getByRole("combobox", { name: /^Combine/ })
    .selectOption("subtract");
  await page.getByText("Transform layer", { exact: true }).click();
  await page.getByLabel("Layer rotation (°)").fill("31");
  await page.getByRole("button", { name: "Apply layers" }).click();
  await idle(page);
  const combined = await mask(page);
  expect(combined.open).toBeLessThan(disk.open);
  expect(combined.open).toBeGreaterThan(50);
  await page.reload();
  await page
    .locator("#views")
    .getByRole("button", { name: "Pattern", exact: true })
    .click();
  await idle(page);
  expect(await mask(page)).toEqual(combined);
});
test("sanitize SVG imports and preserve the last valid artwork", async ({
  page,
}) => {
  await page.goto("./");
  await page
    .locator("#views")
    .getByRole("button", { name: "Pattern", exact: true })
    .click();
  await choose(page, "Vector emblem");
  const file = page.getByLabel("Import artwork");
  const make = (name, drawing) => ({
    name,
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">' +
        drawing +
        "</svg>",
    ),
  });
  const old = await mask(page);
  await file.setInputFiles(
    make(
      "circles.svg",
      '<circle cx="20" cy="20" r="16"/><circle cx="64" cy="60" r="9"/>',
    ),
  );
  await expect(
    page.locator("#controls .note").filter({ hasText: "circles.svg" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Apply artwork" }).click();
  await idle(page);
  const drawn = await mask(page);
  expect(drawn.hash).not.toBe(old.hash);
  expect(drawn.open).toBeGreaterThan(100);
  await file.setInputFiles(
    make("unsupported.svg", '<image href="https://invalid.example/test.png"/>'),
  );
  await expect(page.locator("#controls [role=alert]")).toContainText(
    "geometric SVG",
  );
  expect(await mask(page)).toEqual(drawn);
});
