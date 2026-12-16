import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";

const password = "Ipeot@123";
const otherVertical = "102095";
const otherCentre = "102118";
const gateBlocked = "101989";
const gatePassed = "102037";
const restricted = "102379";
const baseline = "102505";
const scrutiny = "101928";
const chief = "101960";
const pool = "102553";

async function open(page: Page, path: string) {
  await page.evaluate((next) => {
    window.history.pushState({}, "", next);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

async function signIn(page: Page, cpf: string) {
  await page.context().clearCookies();
  const response = await page.request.post("/api/auth/login", {
    data: { cpf, password, instituteId: 100948 },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  await page.goto("/dnt");
  await expect(page.getByRole("navigation")).toBeVisible({ timeout: 20_000 });
}

function sql(statement: string) {
  return execFileSync(
    "docker",
    ["exec", "digi_postgres_db", "psql", "-U", "digi_user", "-d", process.env.E2E_DB || "ipeot_p4_e2e", "-At", "-c", statement],
    { encoding: "utf8" },
  ).trim();
}

test("each role walks its step, and a late click does not add an event", async ({ page }) => {
  test.setTimeout(240_000);
  await page.route("**/api/crud/v1/dashboard", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"data":{"myPendingTasks":0}}' }));
  await page.route("**/api/crud/v1/notifications/mine", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[]}' }));
  await page.route("**/api/crud/v1/wc/notifications", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"notifications":[]}' }));
  await signIn(page, "920008");
  await expect(page.getByRole("navigation")).toContainText("Agree baseline");
  await open(page, `/dnt/initiatives/${baseline}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("DNT/DI", { timeout: 20_000 });
  await page.getByRole("button", { name: "AGREE", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("DNT/DI");
  await expect(page.locator("body")).toContainText("EXECUTION");

  await page.getByLabel("Institute").selectOption({ label: "IPEOT" });
  await expect(page.getByRole("heading", { name: "You have no role in this institute" })).toBeVisible();
  await expect(page.getByRole("navigation")).not.toContainText("Projects");

  await signIn(page, "920001");
  await expect(page.getByRole("navigation")).toContainText("Scrutiny & assignment");
  await open(page, `/dnt/initiatives/${scrutiny}`);
  await page.getByRole("button", { name: "FORWARD", exact: true }).click();
  await expect(page.locator("body")).toContainText("CD_APPROVE");

  await signIn(page, "920002");
  await expect(page.getByRole("navigation")).toContainText("Approval inbox");
  await open(page, `/dnt/initiatives/${chief}`);
  await page.getByRole("button", { name: "APPROVE", exact: true }).click();
  await expect(page.locator("body")).toContainText("DNT_ASSIGN");

  await signIn(page, "920003");
  await expect(page.getByRole("navigation")).toContainText("Assessment");
  await open(page, `/dnt/initiatives/${gateBlocked}`);
  await expect(page.getByText("Gate blocked. Still open: CISO IN_PROGRESS.")).toBeVisible();
  await expect(page.getByRole("button", { name: "SEND TO DGC" })).toBeDisabled();
  await open(page, `/dnt/initiatives/${gatePassed}`);
  await expect(page.getByText("Gate passed. Send to DGC is enabled.")).toBeVisible();
  await expect(page.getByRole("button", { name: "SEND TO DGC" })).toBeEnabled();
  await open(page, `/dnt/initiatives/${otherVertical}`);
  await expect(page.getByRole("alert")).toContainText("Not found / no access");
  await open(page, `/dnt/initiatives/${restricted}`);
  await expect(page.locator("body")).toContainText("CISO finding");

  await signIn(page, "920004");
  await open(page, `/dnt/initiatives/${restricted}`);
  await expect(page.locator("body")).toContainText("locked");
  await expect(page.locator("body")).not.toContainText("ciso-finding.pdf");
  await open(page, `/dnt/initiatives/${otherVertical}`);
  await expect(page.getByRole("alert")).toContainText("Not found / no access");

  await signIn(page, "920008");
  await open(page, `/dnt/initiatives/${restricted}`);
  await expect(page.locator("body")).toContainText("No file can be downloaded");
  await expect(page.locator("body")).not.toContainText("ciso-finding.pdf");
  const ownList = await page.request.get("/api/crud/v1/dnt/initiatives");
  expect(ownList.ok()).toBeTruthy();
  const ownBody = await ownList.json();
  expect(ownBody.initiatives.some((row: { proposal_id: string }) => String(row.proposal_id) === otherCentre)).toBeFalsy();

  await signIn(page, "920017");
  const otherList = await page.request.get("/api/crud/v1/dnt/initiatives");
  const otherBody = await otherList.json();
  expect(otherBody.initiatives.some((row: { proposal_id: string }) => String(row.proposal_id) === otherCentre)).toBeTruthy();
  expect(otherBody.initiatives.some((row: { proposal_id: string }) => String(row.proposal_id) === scrutiny)).toBeFalsy();

  await signIn(page, "920005");
  await expect(page.getByRole("navigation")).toContainText("CIS review queue");
  await expect(page.getByRole("navigation")).not.toContainText("CISO review queue");
  const cisQueue = await page.request.get("/api/crud/v1/dnt/reviews?type=CISO");
  expect(cisQueue.ok()).toBeTruthy();
  expect((await cisQueue.json()).reviews).toEqual([]);

  await signIn(page, "920012");
  await open(page, "/dnt/ciso");
  if (!(await page.getByRole("button", { name: "Claim" }).count())) {
    await page.getByRole("tab", { name: /My reviews/ }).click();
  }
  const claim = page.getByRole("button", { name: "Claim" }).first();
  await expect(claim).toBeVisible();
  await claim.click();
  await expect(page.locator("body")).toContainText("Claimed");

  await signIn(page, "920006");
  await open(page, "/dnt/ciso");
  await expect(page.getByText("Unclaimed CISO review")).toHaveCount(0);

  await signIn(page, "920007");
  const poolList = await page.request.get("/api/crud/v1/dnt/initiatives");
  const poolBody = await poolList.json();
  expect(poolBody.initiatives.some((row: { proposal_id: string }) => String(row.proposal_id) === pool)).toBeTruthy();
  await open(page, "/dnt/dgc");
  await page.getByLabel("Meeting").selectOption({ label: "DEV-AGENDA" });
  await expect(page.getByText("Carried forward")).toBeVisible();
  const line = page.locator("article").filter({ hasText: "Agenda line 3" });
  await line.getByLabel("Decision", { exact: true }).selectOption("POSTPONED");
  await line.getByRole("button", { name: "Record decision" }).click();
  await expect(line.getByRole("alert")).toContainText("Remarks are required");

  await signIn(page, "920015");
  const secondPool = await page.request.get(`/api/crud/v1/dnt/initiatives/${pool}`);
  expect(secondPool.ok()).toBeTruthy();

  await signIn(page, "920001");
  await open(page, `/dnt/initiatives/${otherCentre}`);
  await expect(page.getByRole("button", { name: "FORWARD", exact: true })).toBeVisible();
  const before = sql(`SELECT count(*) FROM wf.workflow_event_log e JOIN pragati.proposal p ON p.workflow_instance_id = e.instance_id WHERE p.proposal_id = ${otherCentre} AND e.action_code = 'FORWARD'`);
  const moved = await page.request.post(`/api/crud/v1/dnt/initiatives/${otherCentre}/actions`, {
    headers: { "Idempotency-Key": "e2e-forward-once" },
    data: { action: "FORWARD" },
  });
  expect(moved.ok()).toBeTruthy();
  await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent === "FORWARD");
    button?.click();
    button?.click();
  });
  await expect(page.getByRole("alert")).toContainText("moved on");
  const after = sql(`SELECT count(*) FROM wf.workflow_event_log e JOIN pragati.proposal p ON p.workflow_instance_id = e.instance_id WHERE p.proposal_id = ${otherCentre} AND e.action_code = 'FORWARD'`);
  expect(before).toBe("0");
  expect(after).toBe("1");
});
