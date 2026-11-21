import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = await import(process.env.LEARNPROOF_PLAYWRIGHT_MODULE ?? "playwright");
const { default: AxeBuilder } = await import(process.env.LEARNPROOF_AXE_MODULE ?? "@axe-core/playwright");
const base = process.env.STARTER_TEST_URL ?? "http://127.0.0.1:5174";
assert.ok(/^https:\/\/learnproof-nine\.vercel\.app$|^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base));
const out = process.env.STARTER_TEST_OUTPUT ?? "outputs/homepage-starter/browser";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const errors = [], writes = [], results = [];
try {
  for (const [width, height] of [[1440, 900], [390, 844], [320, 740]]) {
    const context = await browser.newContext({ viewport: { width, height } });
    await context.route("**/*", (route) => {
      if (!["GET", "HEAD"].includes(route.request().method())) {
        writes.push(route.request().url());
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    const state = page.waitForResponse((r) => r.url() === base + "/api/state" && r.ok());
    await page.goto(base);
    assert.equal((await (await state).json()).user, null);
    await page.waitForLoadState("networkidle");
    const stored = () => page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
    const storageBefore = await stored();
    const requests = [];
    const record = (r) => requests.push(r.url());
    page.on("request", record);
    await page.getByRole("heading", { name: "Start with one quadratic.", exact: true }).waitFor();
    const choices = page.getByRole("group", { name: "Choose the matching factorisation" }).getByRole("button");
    assert.equal(await choices.count(), 4);
    for (let i = 0; i < 4; i++) {
      const bounds = await choices.nth(i).boundingBox();
      assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= height, `Choice ${i} visible without scroll at ${width}px`);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: `${out}/initial-${width}.png` });
    await page.getByRole("button", { name: "Need a hint?", exact: true }).click();
    assert.match(await page.locator("#starter-hint").innerText(), /product is 6.*sum is 5/);
    await choices.nth(1).focus();
    await page.keyboard.press("Enter");
    assert.match(await page.getByRole("status").innerText(), /Check the signs/);
    await choices.nth(2).click();
    assert.match(await page.getByRole("status").innerText(), /Check the middle term/);
    await choices.nth(3).click();
    assert.match(await page.getByRole("status").innerText(), /Check both terms/);
    await choices.nth(0).click();
    assert.match(await page.getByRole("status").innerText(), /Correct.*2 × 3 = 6/);
    assert.equal(await choices.nth(0).getAttribute("aria-pressed"), "true");
    await page.getByRole("button", { name: "Next question", exact: true }).click();
    await page.getByRole("heading", { name: "x squared minus x minus 12", exact: true }).waitFor();
    for (const [index, feedback] of [[0, /−3 \+ 4 = \+1/], [2, /−6 \+ 2 = −4/], [3, /Two negative numbers/], [1, /Correct/]]) {
      await choices.nth(index).click();
      assert.match(await page.getByRole("status").innerText(), feedback);
    }
    await page.getByRole("button", { name: "Next question", exact: true }).click();
    await page.getByRole("heading", { name: "x squared minus 6 x plus 9", exact: true }).waitFor();
    for (const [index, feedback] of [[0, /check the signs/], [1, /−10/], [3, /x terms cancel/], [2, /Correct/]]) {
      await choices.nth(index).click();
      assert.match(await page.getByRole("status").innerText(), feedback);
    }
    await page.screenshot({ path: `${out}/feedback-${width}.png` });
    const axe = await new AxeBuilder({ page }).analyze();
    writeFileSync(`${out}/axe-${width}.json`, JSON.stringify(axe.violations, null, 2));
    assert.deepEqual(axe.violations.map((v) => ({ id: v.id, impact: v.impact })), []);
    await page.getByRole("button", { name: "Practice again", exact: true }).click();
    assert.equal(await page.getByRole("status").innerText(), "");
    assert.deepEqual(await stored(), storageBefore);
    assert.deepEqual(requests, [], "Starter interactions must not send any network requests");
    page.off("request", record);
    await choices.nth(0).click();
    await page.reload();
    await page.getByRole("heading", { name: "x squared plus 5 x plus 6", exact: true }).waitFor();
    assert.equal(await page.getByRole("status").innerText(), "");
    assert.equal(await page.locator(".starter-choice[aria-pressed=true]").count(), 0);
    await page.getByRole("button", { name: "Student access", exact: true }).click();
    await page.getByLabel("Class code", { exact: true }).waitFor();
    await page.goto(base);
    await page.getByRole("button", { name: "Teacher sign in", exact: false }).click();
    await page.getByLabel("Email or existing username", { exact: true }).waitFor();
    await context.close();
    results.push({ width, height, choicesTested: 12, axeViolations: 0, starterRequests: 0, storageChanges: 0, navigation: "passed" });
    console.log(`PASS ${width}px starter: all feedback, keyboard, hint, reset, privacy, axe and entry routes`);
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(writes, []);
  writeFileSync(`${out}/result.json`, JSON.stringify({ passed: true, base, results, errors, writes }, null, 2));
} finally { await browser.close(); }
