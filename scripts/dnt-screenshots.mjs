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
for (const [cpf, name] of menus) {
  await signIn(page, cpf);
  await shot(page, name);
}

await signIn(page, "920003");
await page.goto(`${base}/dnt/initiatives/101989`);
await page.getByRole("status").waitFor();
await shot(page, "gate-blocked");
await page.goto(`${base}/dnt/initiatives/102037`);
await page.getByText("Gate passed").waitFor();
await shot(page, "gate-passed");
await page.goto(`${base}/dnt/initiatives/102095`);
await page.getByRole("alert").waitFor();
await shot(page, "head-other-vertical");
await page.goto(`${base}/dnt/initiatives/102379`);
await page.getByText("CISO finding").waitFor();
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
await page.getByRole("button", { name: "Claim" }).first().waitFor();
await shot(page, "ciso-unclaimed");
await page.getByRole("button", { name: "Claim" }).first().click();
await page.getByText("Claimed").waitFor();
await shot(page, "ciso-claimed");

await signIn(page, "920006");
await page.goto(`${base}/dnt/ciso`);
await page.waitForTimeout(500);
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
async function asUser(cpf, path) {
  await signIn(page, cpf);
  const response = await page.request.get(`${base}/api/crud${path}`);
  checks.push({ cpf, path, status: response.status(), body: (await response.text()).slice(0, 240) });
}
await asUser("920003", "/dnt/initiatives/102095");
await asUser("920008", "/dnt/initiatives");
await asUser("920017", "/dnt/initiatives");
await asUser("920005", "/dnt/reviews?type=CISO");
await asUser("920007", "/dnt/initiatives/102553");
await asUser("920015", "/dnt/initiatives/102553");
fs.writeFileSync(`${out}/api.json`, JSON.stringify(checks, null, 2));
console.log(JSON.stringify(checks, null, 2));

await browser.close();
