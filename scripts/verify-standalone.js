// Run after npm run build and playwright install. Verify an isolated HTML file
// with network requests disabled and independently decode the actual download.
import { chromium, firefox, webkit } from "playwright";
import { PNG } from "pngjs";
import {
  copyFile,
  mkdtemp,
  readFile,
  rm,
  mkdir,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

const types = { chromium, firefox, webkit };
const dir = await mkdtemp(join(tmpdir(), "lumaforge-standalone-"));
const file = join(dir, "studio.html");
const report = [];
try {
  await copyFile(
    process.env.LUMAFORGE_OFFLINE_FILE || "dist/lumaforge-offline.html",
    file,
  );
  const browsers =
    process.argv.length > 2 ? process.argv.slice(2) : Object.keys(types);
  for (const name of browsers) {
    let browser;
    try {
      browser = await types[name].launch();
      const context = await browser.newContext({
        offline: true,
        viewport: { width: 1100, height: 800 },
      });
      const requests = [],
        errors = [];
      await context.route(/^https?:\/\//, (route) => {
        requests.push(route.request().url());
        return route.abort();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (msg) => {
        if (msg.type() === "error") console.error(name, msg.text());
      });
      await page.goto(pathToFileURL(file).href);
      await page.locator("#views button").first().waitFor();
      await page
        .getByRole("button", { name: "Manufacturing", exact: true })
        .click();
      await page.locator("#manufacturing .metric").first().waitFor();
      assert(
        (await page.locator("#manufacturing").textContent()).includes(
          "Mesh integrity",
        ),
      );
      await page
        .locator("#views")
        .getByRole("button", { name: "Pattern", exact: true })
        .click();
      await page.waitForFunction(() => {
        const c = document.querySelector("#target");
        if (c.hidden || !c.width) return false;
        const pixels = c
          .getContext("2d")
          .getImageData(0, 0, c.width, c.height).data;
        let bright = 0;
        for (let i = 0; i < pixels.length; i += 16)
          if (pixels[i] > 140) bright++;
        return bright > 100;
      });
      await page
        .getByRole("button", { name: "Projection", exact: true })
        .click();
      const frame = async () =>
        PNG.sync.read(await page.locator("#scene").screenshot());
      const on = await frame();
      await page.locator("#led").click();
      const off = await frame();
      let dimmed = 0;
      for (let i = 0; i < on.data.length; i += 4)
        if (on.data[i] - off.data[i] > 16) dimmed++;
      assert(
        dimmed > on.width * on.height * 0.003,
        "LED control changes the illuminated wall",
      );
      await page.getByRole("button", { name: "Housing", exact: true }).click();
      await page
        .getByRole("combobox", { name: "Housing shape" })
        .selectOption("square");
      await page.waitForFunction(
        () => !document.querySelector("#stage").classList.contains("loading"),
      );
      await page.locator("#export").click();
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: /Housing STL/ }).click();
      const stl = join(dir, name + ".stl");
      await (await download).saveAs(stl);
      const [decoded] = JSON.parse(
        execFileSync("python3", ["tests/read_models.py", stl], {
          encoding: "utf8",
        }),
      );
      assert(
        decoded.triangles > 1000 &&
          decoded.watertight &&
          decoded.signed_volume > 0,
      );
      assert.deepEqual(requests, [], "HTTP requests in standalone");
      assert.deepEqual(errors, []);
      const output = {
        browser: name,
        version: browser.version(),
        result: "pass",
        dimmedPixels: dimmed,
        triangles: decoded.triangles,
        bytes: (await readFile(stl)).length,
        sha256Triangles: decoded.digest,
      };
      console.log(JSON.stringify(output));
      report.push(output);
    } catch (e) {
      const output = { browser: name, result: "fail", message: e.message };
      report.push(output);
      console.error(name, e.message);
      process.exitCode = 1;
    } finally {
      await browser?.close();
    }
  }
} finally {
  await mkdir("reports", { recursive: true });
  await writeFile(
    process.env.LUMAFORGE_STANDALONE_REPORT || "reports/standalone.json",
    JSON.stringify(report, null, 2) + "\n",
  );
  await rm(dir, { recursive: true, force: true });
}
