import { defineConfig } from "@playwright/test";

const remote = process.env.PLAYWRIGHT_BASE_URL;
const localBase = "http://127.0.0.1:4173/";
const sizes = [
  ["desktop-chromium", "chromium", 1440, 900],
  ["desktop-firefox", "firefox", 1440, 900],
  ["desktop-webkit", "webkit", 1440, 900],
  ["mobile-360", "chromium", 360, 800],
  ["mobile-390", "webkit", 390, 844],
  ["mobile-412", "chromium", 412, 915],
  ["landscape", "webkit", 844, 390],
  ["tablet", "firefox", 768, 1024],
];

export default defineConfig({
  testDir: "./tests/browser",
  timeout: 90000,
  expect: { timeout: 20000 },
  retries: 0,
  workers: 2,
  reporter: [
    ["list"],
    ["html", { open: "never" }],
    ["json", { outputFile: "reports/playwright.json" }],
  ],
  use: {
    baseURL: remote || localBase,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    colorScheme: "dark",
  },
  projects: sizes.map(([name, browserName, width, height]) => ({
    name,
    testIgnore: name === "desktop-chromium" ? [] : ["**/renderer.spec.js"],
    use: {
      browserName,
      viewport: { width, height },
      isMobile: browserName !== "firefox" && width < 900,
      hasTouch: width < 900,
    },
  })),
  webServer: remote
    ? undefined
    : {
        command:
          "python3 -m http.server 4173 --bind 127.0.0.1 --directory dist",
        url: localBase,
        reuseExistingServer: !process.env.CI,
      },
});
