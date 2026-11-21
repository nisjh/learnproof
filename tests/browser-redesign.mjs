import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const { chromium } = await import(
  process.env.LEARNPROOF_PLAYWRIGHT_MODULE ?? "playwright"
);
const { default: AxeBuilder } = await import(
  process.env.LEARNPROOF_AXE_MODULE ?? "@axe-core/playwright"
);
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_EXECUTABLE ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const out = process.cwd() + "/outputs/redesign/";
mkdirSync(out, { recursive: true });
const base = process.env.TEST_URL ?? "http://127.0.0.1:5173";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) throw Error("Local QA only");
// A corrupt optional demo cache must not prevent real account loading.
await context.addInitScript(() => sessionStorage.setItem("lp-demo-student", "{broken"));
const storageContext = await browser.newContext();
await storageContext.addInitScript(() => {
  Object.defineProperty(window, "sessionStorage", { get() { throw new Error("Storage unavailable"); } });
});
const storagePage = await storageContext.newPage();
storagePage.on("pageerror", (e) => errors.push(e.message));
const storageState = storagePage.waitForResponse((r) => r.url() === base + "/api/state" && r.ok());
await storagePage.goto(base + "/?view=register");
await storageState;
await storagePage.getByRole("button", { name: "Create account", exact: true }).waitFor();
await storageContext.close();
console.log("STORAGE_UNAVAILABLE_RECOVERY_PASS");
const started = Date.now();
const email = `ux-${Date.now()}@example.test`;
await page.goto(base + "/?view=register");
await page.getByLabel("Email address").fill(email);
await page
  .getByLabel("Password", { exact: true })
  .fill("test-only-long-password");
await page.getByRole("button", { name: "Create account", exact: true }).click();
console.log("CORRUPT_STORAGE_RECOVERY_PASS");
await page.getByRole("button", { name: "Classes", exact: true }).click();
await page.getByRole("heading", { name: "Create your first class" }).waitFor();
await page
  .getByLabel("Class name", { exact: true })
  .fill("Grade 10 Mathematics");
await page.getByRole("button", { name: "Create class", exact: true }).click();
await page.getByRole("heading", { name: "Grade 10 Mathematics" }).waitFor();
console.log("AUTOMATED_CLASS_SETUP_MS", Date.now() - started);
await page.screenshot({ path: out + "teacher-home.png", fullPage: true });
// Explicit legacy regression fixture; never used to prefill the public builder.
const setup = await (await context.request.get(base + "/api/state")).json();
const templates = await (await context.request.post(base + "/api/action", { data: { action: "templates" } })).json();
await context.request.post(base + "/api/action", { data: { action: "save-check-draft", draft: { classId: setup.classes[0].id, name: "Quadratics: understanding check", objective: "Solve quadratic equations", checkType: "full", questions: templates.questions.filter(q => q.stage !== "practice" && Number(q.id.split("-").pop()) <= 5), mode: "unsupervised", delayDays: 7, reviewMinutes: 5, timeLimit: 20, resources: "Teacher-defined conditions", due: "", reviewed: false } } });
await page.getByRole("button", { name: "+ Create Check", exact: true }).click();
await page
  .getByRole("heading", { name: "What do you want students to understand?" })
  .waitFor();
await page.getByText("Draft saved to your account.", { exact: true }).waitFor();
const wizardReleases = [], wizardArrivals = [];
const wizardArrived = [0, 1].map((i) => new Promise((resolve) => { wizardArrivals[i] = resolve; }));
let wizardSave = 0;
const holdWizardSaves = async (route) => {
  if (route.request().postDataJSON()?.action !== "save-check-draft") return route.continue();
  const index = wizardSave++;
  if (index > 1) return route.continue();
  await new Promise((resolve) => { wizardReleases[index] = resolve; wizardArrivals[index](); });
  await route.continue();
};
await page.route("**/api/action", holdWizardSaves);
await page.getByLabel("Check name", { exact: true }).fill("Temporary draft title");
await wizardArrived[0];
await page.getByLabel("Check name", { exact: true }).fill("Quadratics: understanding check");
wizardReleases[0]();
await wizardArrived[1];
assert.equal(await page.getByText("Draft saved to your account.", { exact: true }).count(), 0);
await page.getByText("Saving draft…", { exact: true }).waitFor();
wizardReleases[1]();
await page.getByText("Draft saved to your account.", { exact: true }).waitFor();
await page.unroute("**/api/action", holdWizardSaves);
console.log("WIZARD_LATEST_DRAFT_STATUS_PASS");
await page.screenshot({ path: out + "wizard-focus.png", fullPage: true });
await page.getByRole("button", { name: "Continue", exact: true }).click();
await page.getByText("Choose and review questions", { exact: true }).waitFor();
await page.screenshot({ path: out + "wizard-questions.png", fullPage: true });
await page.getByRole("button", { name: "Continue", exact: true }).click();
await page.screenshot({ path: out + "wizard-type.png", fullPage: true });
await page.getByRole("button", { name: "Continue", exact: true }).click();
await page.getByRole("checkbox", { name: "I reviewed the questions" }).check();
await page
  .getByRole("button", { name: "Assign to Students", exact: true })
  .click();
await page
  .getByText("Check assigned. Copy your class join link to invite students.")
  .waitFor();
await page.screenshot({ path: out + "assigned-class.png", fullPage: true });
const axe = await new AxeBuilder({ page }).analyze();
console.log(
  "AXE",
  JSON.stringify(
    axe.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => n.target),
    })),
  ),
);
assert.equal(axe.violations.length, 0);
const state = await page.evaluate(
  async () => await (await fetch("/api/state")).json(),
);
const studentContext = await browser.newContext({
  viewport: { width: 390, height: 844 },
});
const student = await studentContext.newPage();
student.on("pageerror", (e) => errors.push(e.message));
await student.goto(
  base + "/?view=join&class=" + state.classes[0].join_code,
);
await student.getByLabel("Learning name").fill("learner17");
await student
  .getByLabel("Private password", { exact: true })
  .fill("student-only-long-password");
await student.getByRole("button", { name: "Join class", exact: true }).click();
await student
  .getByRole("button", { name: /Quadratics: understanding check/ })
  .click();
await student
  .getByRole("button", { name: "Start Check", exact: true })
  .waitFor();
await student.screenshot({
  path: out + "student-home-mobile.png",
  fullPage: true,
});
await student.getByRole("button", { name: "Start Check", exact: true }).click();
await student
  .getByRole("heading", { name: "Take a moment. Think it through." })
  .waitFor();
await student.screenshot({
  path: out + "student-check-mobile.png",
  fullPage: true,
});
const axestudent = await new AxeBuilder({ page: student }).analyze();
console.log(
  "AXE_STUDENT",
  JSON.stringify(
    axestudent.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => n.target),
    })),
  ),
);
assert.equal(axestudent.violations.length, 0);
// Exercise the real browser -> API -> local D1 journey using teacher-visible keys.
const assignment = await page.evaluate(
  async (id) => await (await fetch("/api/state?session=" + id)).json(),
  state.sessions[0].id,
);
const keys = assignment.selected.questions;
process.on("uncaughtException", async (e) => {
  console.error(e.message);
  console.log("STUDENT_SCREEN", await student.locator("body").innerText());
  console.log("JS_ERRORS", errors);
  await student.screenshot({ path: out + "failure.png", fullPage: true });
  await browser.close();
  process.exit(1);
});
async function complete(stage, wrong = false) {
  const qs = keys.filter((q) => q.stage === stage);
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i],
      answer = wrong && i === 0 ? "999" : q.answer;
    await student
      .getByRole("heading", { name: q.prompt, exact: true })
      .waitFor();
    const input = student.getByLabel("Your answer", { exact: true });
    if (q.kind === "choice") await input.selectOption(answer);
    else await input.fill(answer);
    await student
      .getByRole("button", { name: "Set to 50%", exact: true })
      .click();
    if (i === 0 && stage === "baseline") {
      await student.getByText("Draft saved", { exact: true }).waitFor();
      // Hold two real local saves: the older acknowledgement must not mark newer edits saved.
      const releases = [], arrivals = [];
      const arrived = [0, 1].map((i) => new Promise((resolve) => { arrivals[i] = resolve; }));
      let saveIndex = 0;
      const holdSaves = async (route) => {
        if (route.request().postDataJSON()?.action !== "save-draft") return route.continue();
        const index = saveIndex++;
        if (index > 1) return route.continue();
        await new Promise((resolve) => { releases[index] = resolve; arrivals[index](); });
        await route.continue();
      };
      await student.route("**/api/action", holdSaves);
      await student.locator("#confidence").fill("25");
      await arrived[0];
      await student.locator("#confidence").fill("75");
      await student.waitForTimeout(800); // The second debounce has elapsed while save one is held.
      assert.equal(saveIndex, 1, "Draft saves must preserve edit order");
      const olderResponse = student.waitForResponse((r) => r.request().postData()?.includes('"save-draft"') && r.ok());
      releases[0]();
      await olderResponse;
      await arrived[1];
      await student.waitForTimeout(100); // Allow the acknowledgement render before asserting.
      await student.getByText("Saving…", { exact: true }).waitFor();
      assert.equal(await student.getByText("Draft saved", { exact: true }).count(), 0);
      releases[1]();
      await student.getByText("Draft saved", { exact: true }).waitFor();
      await student.unroute("**/api/action", holdSaves);
      console.log("LATEST_DRAFT_STATUS_PASS");
      await student.reload();
      await student
        .getByRole("button", { name: "Start Check", exact: true })
        .click();
      assert.equal(
        await student.getByLabel("Your answer", { exact: true }).inputValue(),
        answer,
      );
    }
    await student
      .getByRole("button", {
        name: i === qs.length - 1 ? "Submit assessment" : "Next question",
        exact: false,
      })
      .click();
  }
  await student
    .getByText("Submitted and saved. Your next step is ready.")
    .waitFor();
}
await complete("baseline");
await student
  .getByRole("button", { name: "Continue Learning", exact: true })
  .click();
await student
  .getByRole("button", { name: "Close dialog", exact: true })
  .click();
await student.getByRole("button", { name: "Start Check", exact: true }).click();
await complete("immediate", true);
await student
  .getByRole("button", { name: "Start practice", exact: true })
  .click();
const studentState = await student.evaluate(
  async () => await (await fetch("/api/state")).json(),
);
for (let i = 0; i < studentState.practice.length; i++) {
  if (i > 0)
    await student
      .getByRole("button", { name: "Start practice", exact: true })
      .click();
  const practiceKey = keys.find((q) => q.id === studentState.practice[i].id);
  const input = student.getByLabel("Your answer", { exact: true });
  if (practiceKey.kind === "choice")
    await input.selectOption(practiceKey.answer);
  else await input.fill(practiceKey.answer);
  await student.getByLabel(/Confidence/).fill("70");
  await student.getByRole("button", { name: /Retrieve & check/ }).click();
  await student
    .getByText("Your first retrieval is recorded.", { exact: false })
    .waitFor();
  await student
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
}
// Only the isolated local QA database is time-shifted; production has no clock override.
execFileSync(
  process.execPath,
  [
    "--import",
    "./scripts/sites-env.mjs",
    "node_modules/wrangler/bin/wrangler.js",
    "d1",
    "execute",
    "DB",
    "--local",
    "--config",
    "dist/server/wrangler.json",
    "--persist-to",
    process.env.TEST_PERSIST_PATH ?? ".wrangler/redesign-qa",
    "--command",
    `UPDATE participants SET review_started=1 WHERE session_id='${assignment.selected.id}'; UPDATE attempts SET retention_due=(unixepoch('now') * 1000 + 10000) WHERE participant_id IN (SELECT id FROM participants WHERE session_id='${assignment.selected.id}') AND stage='immediate';`,
  ],
  { stdio: "pipe" },
);
await student
  .getByRole("button", { name: "Finish review", exact: true })
  .click();
await student.getByRole("heading", { name: "Retention check scheduled", exact: true }).waitFor();
await student.getByRole("button", { name: "Start Check", exact: true }).waitFor({ timeout: 15000 });
console.log("RETENTION_UNLOCK_WITHOUT_RELOAD_PASS");
await student.getByRole("button", { name: "Start Check", exact: true }).click();
await complete("delayed");
await student
  .getByRole("heading", { name: "Check complete", exact: true })
  .waitFor();
await student.getByRole("button", { name: "Toggle navigation" }).click();
await student.getByRole("button", { name: "Progress", exact: true }).click();
await student.screenshot({
  path: out + "student-progress-mobile.png",
  fullPage: true,
});
await page.getByRole("button", { name: "View insights", exact: true }).click();
await page
  .getByRole("button", { name: /Quadratics: understanding check/ })
  .click();
await page.screenshot({ path: out + "teacher-insights.png", fullPage: true });
const finalState = await page.evaluate(
  async (id) => await (await fetch("/api/state?session=" + id)).json(),
  assignment.selected.id,
);
assert.equal(finalState.metrics.completed, 1);
console.log("FULL_BROWSER_CYCLE", finalState.metrics.stages);
console.log("WIZARD_SETUP_MINUTES", finalState.selected.setup_minutes);
console.log("ERRORS", errors);
assert.equal(errors.length, 0);
await browser.close();
