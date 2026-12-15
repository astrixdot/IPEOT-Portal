// DEV ONLY. Saves the Phase 4 review screenshots from the local app.
import { chromium } from "@playwright/test";
import fs from "node:fs";

const base = process.env.SHOT_BASE || "http://127.0.0.1:5173";
const out = "/tmp/dnt-shots";
fs.mkdirSync(out, { recursive: true });
const password = "Ipeot@123";

async function signIn(page, cpf) {
  await page.context().clearCookies();
  await page.goto(`${base}/login`);
  await page.getByLabel("CPF no. / Domain ID").fill(cpf);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  const chooser = page.getByRole("heading", { name: "Choose institute" });
  await Promise.race([
    page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 15_000 }),
    chooser.waitFor({ timeout: 15_000 }),
  ]);
  if (await chooser.isVisible()) {
    await page.getByRole("button", { name: /Digital & Technology/ }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  }
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

async function shot(page, name) {
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  console.log(name);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.route("**/api/crud/v1/dashboard", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"data":{"myPendingTasks":0}}' }));
await page.route("**/api/crud/v1/notifications/mine", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[]}' }));

const menus = [
  ["920001", "menu-coordinator"],
  ["920002", "menu-chief"],
  ["920003", "menu-head"],
  ["920004", "menu-member"],
  ["920005", "menu-cis"],
  ["920006", "menu-ciso"],
  ["920007", "menu-dgc"],
  ["920008", "menu-wc"],
  ["920009", "menu-l1"],
  ["920010", "menu-viewer"],
  ["920013", "menu-head-rm"],
  ["920017", "menu-wc-other"],
];
if (process.env.SKIP_MENUS !== "1") {
  for (const [cpf, name] of menus) {
    await signIn(page, cpf);
    await shot(page, name);
  }
}

await signIn(page, "920003");
await page.goto(`${base}/dnt/initiatives/101989`);
await page.getByText("Gate blocked. Still open: CISO IN_PROGRESS.").waitFor();
await shot(page, "gate-blocked");
await page.goto(`${base}/dnt/initiatives/102037`);
await page.getByText("Gate passed. Send to DGC is enabled.").waitFor();
await shot(page, "gate-passed");
await page.goto(`${base}/dnt/initiatives/102095`);
await page.getByRole("alert").waitFor();
await shot(page, "head-other-vertical");
await page.goto(`${base}/dnt/initiatives/102379`);
await page.getByText("DEV ONLY · CISO finding").waitFor();
await shot(page, "detail-head");
await page.goto(`${base}/dnt/change`);
await page.getByLabel("Initiative").selectOption("102295");
await page.getByLabel("Proposed end").fill("2027-07-20");
await page.getByText("within tolerance").waitFor();
await shot(page, "change-within");
await page.getByLabel("Proposed end").fill("2027-08-05");
await page.getByText("goes to Chief Digital").waitFor();
await shot(page, "change-chief");

await signIn(page, "920012");
await page.goto(`${base}/dnt/ciso`);
const unclaimed = page.locator("li", { hasText: "Unclaimed CISO review" });
await unclaimed.getByRole("button", { name: "Claim" }).waitFor();
await shot(page, "ciso-unclaimed");
await unclaimed.getByRole("button", { name: "Claim" }).click();
await page.getByText("Claimed. Only you can act on it now.").waitFor();
await shot(page, "ciso-claimed");

await signIn(page, "920006");
await page.goto(`${base}/dnt/ciso`);
await page.getByRole("heading", { name: "CISO review queue" }).waitFor();
await page.getByText("Unclaimed CISO review").waitFor({ state: "hidden" });
await shot(page, "ciso-other-queue");

await signIn(page, "920004");
await page.goto(`${base}/dnt/initiatives/102379`);
await page.getByText("locked").first().waitFor();
await shot(page, "detail-member");
await page.goto(`${base}/dnt/initiatives/102095`);
await page.getByRole("alert").waitFor();
await shot(page, "member-other-vertical");

await signIn(page, "920008");
await page.goto(`${base}/dnt/initiatives/102379`);
await page.getByText("No file can be downloaded").waitFor();
await shot(page, "detail-wc");
await shot(page, "switcher-dnt");
await page.getByLabel("Institute").selectOption({ label: "IPEOT" });
await page.getByRole("heading", { name: "You have no role in this institute" }).waitFor();
await shot(page, "no-role");

const checks = [];
async function asUser(cpf, path, method = "GET") {
  await signIn(page, cpf);
  const response = await page.request.fetch(`${base}/api/crud/v1${path}`, { method });
  const text = await response.text();
  let summary = text.slice(0, 180);
  try {
    const body = JSON.parse(text);
    if (Array.isArray(body.initiatives)) {
      const ids = body.initiatives.map((row) => String(row.proposal_id));
      summary = `count ${ids.length}; 101928 ${ids.includes("101928")}; 102118 ${ids.includes("102118")}; 102095 ${ids.includes("102095")}`;
    } else if (Array.isArray(body.reviews)) summary = `reviews ${body.reviews.length}`;
    else if (body.error) summary = body.error;
    else if (body.proposal_no) summary = `${body.proposal_no} ${body.stage_code}`;
  } catch { /* keep the text slice */ }
  checks.push({ cpf, method, path, status: response.status(), summary });
}
await asUser("920003", "/dnt/initiatives/102095");
await asUser("920003", "/dnt/initiatives");
await asUser("920004", "/dnt/initiatives/102095");
await asUser("920008", "/dnt/initiatives");
await asUser("920017", "/dnt/initiatives");
await asUser("920005", "/dnt/reviews?type=CISO");
await asUser("920005", "/dnt/reviews/102085/claim", "POST");
await asUser("920007", "/dnt/initiatives/102553");
await asUser("920015", "/dnt/initiatives/102553");
fs.writeFileSync(`${out}/api.json`, JSON.stringify(checks, null, 2));
console.log(JSON.stringify(checks, null, 2));

await browser.close();
