import { chromium } from "playwright";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
page.on("pageerror", (e) => console.log(e));
page.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 400));
});
await page.goto("http://127.0.0.1:5173");
await page
  .waitForSelector("td", { timeout: 12000 })
  .catch(() => console.log("no rows"));
console.log((await page.locator("body").innerText()).slice(0, 300));
await page.screenshot({ path: "artifacts/preview.png" });
await browser.close();
