// Signed-out smoke test of a deployed site. Usage: node tests/live.mjs https://owner.github.io/repo
import { chromium } from "playwright-core";
const BASE = process.argv[2].replace(/\/$/, "");
const browser = await chromium.launch({ channel: "chrome" });
const routes = ["", "dashboard/", "projects/", "projects/view/", "milestones/", "sprints/", "sprints/view/", "tasks/", "calendar/", "team/", "reports/", "knowledge-base/", "notifications/", "settings/"];
const problems = [];
async function visit(route, expect) {
  const page = await browser.newPage();
  page.on("console", (m) => { if (m.type() === "error") problems.push(`${route}: ${m.text()}`); });
  page.on("pageerror", (e) => problems.push(`${route}: ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400) problems.push(`${route}: ${r.status()} ${r.url()}`); });
  try {
    const res = await page.goto(`${BASE}/${route}`); if (res.status() !== 200) problems.push(`${route}: HTTP ${res.status()}`);
    await page.getByRole("heading", { name: expect }).waitFor({ timeout: 10000 });
    await page.reload(); await page.getByRole("heading", { name: expect }).waitFor({ timeout: 10000 });
  } catch (e) { problems.push(`${route}: ${e.message.split("\n")[0]}`); }
  return page;
}
for (let i = 0; i < routes.length; i += 5) await Promise.all(routes.slice(i, i + 5).map((r) => visit(r, "Sign in").then((p) => p.close())));
await (await visit("set-password/", "This link isn't valid")).close();
const login = await visit("login/", "Sign in");
if (process.argv[3]) await login.screenshot({ path: process.argv[3] });
const color = await login.getByRole("button", { name: "Sign in" }).evaluate((b) => getComputedStyle(b).backgroundColor);
if (color === "rgba(0, 0, 0, 0)" || color === "rgb(239, 239, 239)") problems.push("styles missing");
await browser.close();
console.log(problems.length ? problems.join("\n") : `All ${routes.length + 2} routes load, survive a refresh and ask for sign-in without console errors`);
process.exit(problems.length ? 1 : 0);
