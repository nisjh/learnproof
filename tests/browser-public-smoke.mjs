import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = await import(process.env.LEARNPROOF_PLAYWRIGHT_MODULE ?? "playwright");
const base = process.env.PUBLIC_TEST_URL ?? "https://learnproof-nine.vercel.app";
assert.ok(/^https:\/\/learnproof-nine\.vercel\.app$|^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base));
const out = process.env.PUBLIC_TEST_OUTPUT ?? "outputs/verification/public";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_EXECUTABLE ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
const errors = [], blockedWrites = [];
try {
  for (const [width, mode] of [[1440, "corrupt"], [390, "unavailable"]]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    // Public verification is anonymous and read-only, even if a UI action regresses.
    await context.route("**/*", (route) => {
      if (!["GET", "HEAD"].includes(route.request().method())) {
        blockedWrites.push(route.request().url());
        return route.abort();
      }
      return route.continue();
    });
    await context.addInitScript((storageMode) => {
      if (storageMode === "corrupt") sessionStorage.setItem("lp-demo-student", "{broken");
      else Object.defineProperty(window, "sessionStorage", { get() { throw Error("Storage unavailable"); } });
    }, mode);
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    const stateResponse = page.waitForResponse((r) => r.url() === base + "/api/state");
    const response = await page.goto(base);
    assert.equal(response.status(), 200);
    const state = await stateResponse;
    assert.equal(state.status(), 200);
    assert.equal((await state.json()).user, null);
    const brand = page.locator(".aiwise-banner");
    assert.equal(await brand.getAttribute("href"), "https://aiwise-network.vercel.app/");
    assert.match(await brand.innerText(), /An AIWISE tool/);
    await brand.waitFor({ state: "visible" });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.getByRole("heading", { name: "Create a class and retention test.", exact: true }).waitFor();
    assert.doesNotMatch(await page.locator("main").innerText(), /factoring|quadratic/i);
    await page.screenshot({ path: `${out}/home-${width}.png`, fullPage: false });
    await page.getByLabel("Class name", { exact: true }).fill("Browser-only verification class");
    await page.getByLabel("Check name", { exact: true }).fill("Unsaved browser-only check");
    await page.getByLabel("Learning objective", { exact: true }).fill("Review an idea without publishing.");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("heading", { name: "Choose and review questions", exact: true }).waitFor();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    assert.equal(await page.getByLabel("Check name", { exact: true }).inputValue(), "Unsaved browser-only check");
    await page.reload();
    assert.equal(await page.getByLabel("Check name", { exact: true }).inputValue(), "");
    await page.getByText("Teacher sign in", { exact: false }).click();
    await page.getByLabel("Email or existing username", { exact: true }).waitFor();
    await page.getByLabel("Password", { exact: true }).waitFor();
    await page.goto(base);
    await page.getByRole("button", { name: "Student access", exact: true }).click();
    await page.getByLabel("Class code", { exact: true }).waitFor();
    await page.getByLabel("Learning name", { exact: true }).waitFor();
    await context.close();
    console.log(`PASS anonymous ${width}px navigation, branding, and ${mode} storage recovery`);
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(blockedWrites, []);
  writeFileSync(`${out}/result.json`, JSON.stringify({ passed: true, base, anonymousOnly: true, writes: 0, errors }, null, 2));
} finally {
  await browser.close();
}
