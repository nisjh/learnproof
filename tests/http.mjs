import assert from "node:assert/strict";
const base = process.env.TEST_URL ?? "http://127.0.0.1:5173";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base))
  throw Error("HTTP mutation tests are restricted to localhost.");
const jar = new Map();
async function call(path, body, cookies = jar, origin = base) {
  const res = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  for (const c of res.headers.getSetCookie()) {
    const [kv] = c.split(";");
    const [k, v] = kv.split("=");
    cookies.set(k, v);
  }
  return res;
}
let count = 0;
async function check(name, fn) {
  await fn();
  console.log("PASS " + name);
  count++;
}
let demo, teacherJar;
await check("landing and documentation HTTP 200", async () => {
  assert.equal((await call("/")).status, 200);
  assert.equal((await call("/research-guide.html")).status, 200);
});
await check("anonymous state and export denial", async () => {
  assert.equal((await (await call("/api/state")).json()).user, null);
  assert.equal((await call("/api/export?session=not-owned")).status, 401);
});
await check("cross-origin mutation blocked", async () => {
  assert.equal(
    (
      await call(
        "/api/action",
        { action: "demo" },
        jar,
        "https://untrusted.example",
      )
    ).status,
    403,
  );
});
await check(
  "demo persists into actual D1 and HttpOnly cookies are issued",
  async () => {
    const r = await call("/api/action", { action: "demo" });
    assert.equal(r.status, 200);
    assert.ok(
      r.headers
        .getSetCookie()
        .every((x) => x.includes("HttpOnly") && x.includes("SameSite=Strict")),
    );
    demo = await r.json();
    assert.ok(demo.id);
    assert.equal(demo.cookie, undefined);
    assert.equal(demo.demoStaff, undefined);
    teacherJar = new Map(jar);
    const state = await (await call("/api/state?session=" + demo.id)).json();
    assert.equal(state.selected.synthetic, 1);
    assert.equal(state.metrics.completed, 11);
  },
);
await check("student switch and no answer leakage", async () => {
  assert.equal(
    (
      await call("/api/action", {
        action: "demo-student",
        participantId: demo.demoStudent.id,
      })
    ).status,
    200,
  );
  const s = await (await call("/api/state")).json();
  assert.equal(s.user.role, "student");
  assert.equal(s.user.synthetic, 1);
  const r = await call("/api/action", { action: "start", stage: "baseline" });
  const q = await r.json();
  assert.equal(q.questions.length, 5);
  assert.ok(
    q.questions.every((q) => !q.answer && !q.explanation && !q.patterns),
  );
  const submitted = await call("/api/action", {
    action: "submit",
    stage: "baseline",
    answers: q.questions.map((q) => ({
      id: q.id,
      answer: "0",
      confidence: 75,
      timeMs: 5000,
    })),
  });
  assert.equal(submitted.status, 200);
  const report = await (await call("/api/state")).json();
  assert.equal(report.reports[0].withheld, true);
  assert.equal((await call("/api/export?session=" + demo.id)).status, 401);
});
await check("teacher return and release feedback", async () => {
  assert.equal(
    (await call("/api/action", { action: "demo-return" })).status,
    200,
  );
  assert.equal(
    (
      await call("/api/action", {
        action: "window",
        sessionId: demo.demoStudent.sessionId,
        stage: "closed",
      })
    ).status,
    200,
  );
  const state = await (
    await call("/api/state?session=" + demo.demoStudent.sessionId)
  ).json();
  assert.equal(state.metrics.stages[0].n, 1);
  assert.equal(state.participants[0].responses[0].confidence, 75);
});
await check("CSV headers, actual D1 data and access isolation", async () => {
  const r = await call("/api/export?session=" + demo.id);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /text\/csv/);
  assert.ok((await r.text()).includes("synthetic"));
  const stranger = new Map();
  await call("/api/action", { action: "demo" }, stranger);
  assert.equal(
    (await call("/api/state?session=" + demo.id, undefined, stranger)).status,
    403,
  );
  assert.equal(
    (await call("/api/export?session=" + demo.id, undefined, stranger)).status,
    403,
  );
});
await check("material endpoint enforces authentication, same origin and bounded PDF validation", async()=>{
 const body={action:'pilot-material-upload',name:'lesson.pdf',base64:Buffer.from('%PDF-1.4\nBT (Factoring signs.) Tj ET\n%%EOF').toString('base64')};
 assert.equal((await call('/api/material',body,new Map())).status,401);
 assert.equal((await call('/api/material',body,teacherJar,'https://untrusted.example')).status,403);
 const r=await call('/api/material',body,teacherJar);assert.equal(r.status,200);const m=await r.json();assert.ok(m.id);assert.equal(m.base64,undefined);
 assert.equal((await call('/api/material',{...body,name:'bad.exe'},teacherJar)).status,400);
 await call('/api/action',{action:'pilot-material-delete',materialId:m.id},teacherJar);
});
console.log(`\n${count} HTTP checks passed against local D1.`);
