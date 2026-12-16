import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { unzipSync } from "fflate";
import assert from "node:assert/strict";
const version = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
const dir = fs.mkdtempSync(path.resolve("artifacts/run-"));
for (const [file, data] of Object.entries(
  unzipSync(
    fs.readFileSync("artifacts/dataverse-workbench-v" + version + ".zip"),
  ),
)) {
  const dest = path.resolve(dir, file);
  assert(dest.startsWith(dir + path.sep));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, data);
}
const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  args: [
    "--enable-unsafe-extension-debugging",
    "--disable-features=DisableLoadExtensionCommandLineSwitch",
  ],
  ignoreDefaultArgs: ["--disable-extensions"],
  viewport: { width: 1366, height: 768 },
});
try {
  const page = context.pages()[0];
  const browser = await context.browser().newBrowserCDPSession();
  const { id } = await browser.send("Extensions.loadUnpacked", { path: dir });
  console.log("Loaded extracted package");
  const errors = [];
  context.on("page", (p) =>
    p.on("pageerror", (e) => {
      errors.push(e);
      console.error(e);
    }),
  );
  const { createServer } = await import("vite");
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  const f = await vite.ssrLoadModule("/src/fixtures.ts");
  const { parse, compile } = await vite.ssrLoadModule("/src/find/query.ts");
  await vite.close();
  const tables = [f.account, f.contact, f.user];
  const label = (en, ru) => ({
    LocalizedLabels: [
      { LanguageCode: 1033, Label: en },
      { LanguageCode: 1049, Label: ru },
    ],
  });
  let slow = false,
    mismatch = false,
    denied = false,
    calls = 0;
  const seen = [];
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === "chrome-extension:") return route.continue();
    const op = url.pathname.split("/").at(-1);
    assert(
      ["northwind.crm.dynamics.com", "contoso.crm.dynamics.com"].includes(
        url.hostname,
      ),
    );
    assert.equal(route.request().method(), "GET");
    if (op === "main.aspx")
      return route.fulfill({ contentType: "text/html", body: "Synthetic" });
    const json = (data) => route.fulfill({ json: data });
    const list = (value) => json({ value });
    if (op === "WhoAmI")
      return json({
        OrganizationId: f.id(url.host.startsWith("northwind") ? 1 : 2),
        UserId: f.id(mismatch ? 10 : 11),
      });
    if (op === "EntityDefinitions")
      return list(
        tables.map((a, i) => ({
          LogicalName: a.name,
          SchemaName: a.schema,
          EntitySetName: a.set,
          PrimaryIdAttribute: a.key,
          PrimaryNameAttribute: a.primary,
          DisplayName: label(
            a.label,
            ["Организации", "Контакты", "Пользователи"][i],
          ),
        })),
      );
    if (op === "savedqueries")
      return list(f.views.map((v) => ({ name: v.name, fetchxml: v.xml })));
    if (op === "userqueries") return list([]);
    const t =
      tables.find(
        (a) => url.pathname.includes("'" + a.name + "'") || op === a.set,
      ) || f.account;
    const fields = f.attributes(t, "en");
    if (op === "Attributes")
      return list(
        fields.map((a, i) => ({
          LogicalName: a.name,
          DisplayName: label(a.label, f.attributes(t, "ru")[i].label),
          AttributeType: a.type,
        })),
      );
    if (op.endsWith("Metadata"))
      return list(
        fields.map((a) => ({
          LogicalName: a.name,
          DateTimeBehavior: { Value: a.behavior },
          Targets: a.targets,
          OptionSet: {
            Options:
              a.options?.map(([Value, n]) => ({ Value, Label: label(n, n) })) ||
              [],
          },
        })),
      );
    if (op.startsWith("EntityDefinitions"))
      return json({
        OneToManyRelationships:
          t === f.account
            ? [
                {
                  SchemaName: "account_contacts",
                  ReferencingEntity: "contact",
                  ReferencingAttribute: "parentcustomerid",
                  ReferencedAttribute: "accountid",
                },
              ]
            : [],
        ManyToOneRelationships: [],
        ManyToManyRelationships: [],
      });
    if (denied) return route.fulfill({ status: 403 });
    const xml = url.searchParams.get("fetchXml");
    seen.push(xml);
    calls++;
    if (slow) {
      await new Promise((resolve) => setTimeout(resolve, 900));
      return list([{ name: "Late result" }]);
    }
    const plain = xml.replace(
      / (page|count|returntotalrecordcount|paging-cookie)="[^"]+"/g,
      "",
    );
    const q = parse(plain).q || f.example;
    const index = Number(/ page="(\d+)"/.exec(xml)?.[1] || 1),
      size = Number(/ count="(\d+)"/.exec(xml)?.[1] || 25);
    const result = f.simulate(t, q, index, size);
    const cookie =
      '<cookie pagingcookie="' +
      encodeURIComponent(
        encodeURIComponent('<cookie page="' + index + '" />'),
      ) +
      '"/>';
    return json({
      value: result.rows,
      "@Microsoft.Dynamics.CRM.totalrecordcount": result.total,
      "@Microsoft.Dynamics.CRM.fetchxmlpagingcookie": result.more
        ? cookie
        : undefined,
    });
  });
  const button = (p, name) => p.getByRole("button", { name, exact: true });
  async function launch(source, org) {
    await source.goto("https://" + org + ".crm.dynamics.com/main.aspx");
    await source.bringToFront();
    const tabs = (
      await browser.send("Target.getTargets", { filter: [{ type: "tab" }] })
    ).targetInfos;
    const target = tabs.find((i) => i.url === source.url()) || tabs.at(-1);
    await browser.send("Extensions.triggerAction", {
      id,
      targetId: target.targetId,
    });
    await source.waitForTimeout(800);
    const pop = (await browser.send("Target.getTargets")).targetInfos.find(
      (i) => i.url.endsWith("popup.html"),
    );
    assert(pop, "Missing popup");
    const { sessionId } = await browser.send("Target.attachToTarget", {
      targetId: pop.targetId,
    });
    const ready = context.waitForEvent("page", {
      predicate: (p) => p.url().includes("/index.html"),
      timeout: 8000,
    });
    await browser.send("Target.sendMessageToTarget", {
      sessionId,
      message: JSON.stringify({
        id: 1,
        method: "Runtime.evaluate",
        params: { expression: "document.querySelector('.launch')?.click()" },
      }),
    });
    const p = await ready;
    p.setDefaultTimeout(5000);
    await button(p, "Table").waitFor();
    return p;
  }
  const p = await launch(page, "northwind");
  const click = (name) => button(p, name).click();
  const shot = async (name) => {
    await p.waitForTimeout(180);
    await p.screenshot({ path: "docs/images/" + name + ".png" });
  };
  const run = async () => {
    await p.keyboard.press("Control+Enter");
    await p.locator("article:visible td").first().waitFor();
    await p.waitForTimeout(200);
  };
  await click("Table");
  await p.locator(".picklist button").first().click();
  await click("View");
  await p.locator(".picklist button").last().click();
  await p.locator(".condition").first().waitFor();
  await run();
  await shot("workspace");
  await click("Group");
  await p.locator(".nested").getByText("Condition", { exact: true }).click();
  await p.locator(".nested .condition").waitFor();
  await p.locator(".sub > .actions button").last().click();
  await p.locator(".toolbar .bordered").click();
  await button(p, "Add column").click();
  await p.locator(".picklist button").filter({ hasText: "Account ID" }).click();
  await p.locator(".columnlist > .row").last().locator("button").last().click();
  await click("Done");
  const bottom = await p.locator("tbody tr").nth(4).boundingBox();
  assert(bottom.y + bottom.height < 726);
  await p.setViewportSize({ width: 1280, height: 720 });
  await click("Settings");
  await p.locator("dialog select").first().selectOption("ru");
  await p.locator("dialog select").last().selectOption("dark");
  await p.keyboard.press("Escape");
  await shot("dark-ru");
  await p.locator(".switch input").click();
  await p.locator(".resultsbar select").selectOption("raw");
  await shot("raw");
  await p.setViewportSize({ width: 740, height: 720 });
  await shot("narrow");
  await click("Настройки");
  await p.locator("dialog select").first().selectOption("en");
  await p.locator("dialog select").last().selectOption("light");
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 1920, height: 1080 });
  await p.locator(".switch input").click();
  await click("FetchXML");
  const area = p.locator("article:visible textarea");
  await area.fill('<fetch><entity name="account"></fetch>');
  await p.locator(".query .error").waitFor();
  await shot("xml-error");
  const nested = {
    ...f.example,
    columns: ["name", "accountid", "ownerid", "statecode", "statuscode"].map(
      (name) => ({ name }),
    ),
    links: [
      {
        name: "contact",
        from: "parentcustomerid",
        to: "accountid",
        alias: "contact1",
        outer: false,
        links: [],
        filter: {
          logic: "and",
          items: [
            {
              field: "emailaddress1",
              op: "ends-with",
              values: ["@example.com"],
            },
          ],
        },
      },
    ],
    filter: {
      logic: "and",
      items: [
        ...f.example.filter.items.slice(0, 2),
        {
          logic: "or",
          items: [
            { field: "name", op: "not-null", values: [] },
            { field: "revenue", op: "gt", values: ["0"] },
          ],
        },
      ],
    },
  };
  await area.fill(compile(nested));
  await click("Filters");
  await p.locator(".related .condition").waitFor();
  await p.waitForTimeout(250);
  await run();
  await p.locator(".switch input").click();
  await p.locator(".split").press("ArrowDown");
  for (let i = 0; i < 14; i++) await p.locator(".split").press("ArrowDown");
  await shot("nested");
  await p.locator("th button").first().click();
  await p.waitForTimeout(200);
  assert(seen.at(-1).includes('descending="true"'));
  await click("Next");
  await p.waitForTimeout(300);
  assert(seen.at(-1).includes("paging-cookie"));
  const record = context.waitForEvent("page");
  await p.locator("td a").first().click();
  const opened = await record;
  assert(
    opened
      .url()
      .includes("northwind.crm.dynamics.com/main.aspx?pagetype=entityrecord"),
  );
  await opened.close();
  p.once("dialog", (d) => d.accept("Saved sample"));
  await click("Save");
  await click("Saved");
  await p.locator("dialog button").filter({ hasText: "Saved sample" }).click();
  const current = p.locator("article:visible");
  const action = (name) => button(current, name).click();
  await action("FetchXML");
  assert((await area.inputValue()).includes("@example.com"));
  await area.fill(
    (await area.inputValue()).replace('value="30"', 'value="29"'),
  );
  await action("Filters");
  await p.waitForTimeout(250);
  await run();
  await action("Export");
  await p.locator('dialog select[aria-label="Scope"]').selectOption("all");
  const downloaded = p.waitForEvent("download");
  await action("Download");
  const file = await downloaded;
  const sheet = unzipSync(fs.readFileSync(await file.path()))[
    "xl/worksheets/sheet1.xml"
  ];
  assert(new TextDecoder().decode(sheet).includes("00000000-1234-4333-8888"));
  console.log(
    "Nested query, sorting, paging, open, save, XML edit and XLSX passed",
  );
  await action("FetchXML");
  const unsupported =
    '<fetch top="5"><entity name="account"><all-attributes /></entity></fetch>';
  await area.fill(unsupported);
  await run();
  assert.equal(seen.at(-1), unsupported);
  const aggregate = {
    ...f.example,
    orders: [],
    aggregate: true,
    columns: [
      { name: "ownerid", fn: "group", alias: "owner" },
      { name: "accountid", fn: "count", alias: "total" },
    ],
  };
  await area.fill(compile(aggregate));
  await action("Filters");
  await run();
  assert.equal(await current.locator("tbody tr").count(), 5);
  assert.equal(await current.locator("td a").count(), 0);
  slow = true;
  const sent = p
    .context()
    .waitForEvent("request", (request) => request.url().includes("fetchXml="));
  await p.keyboard.press("Control+Enter");
  await sent;
  await current.locator(".toolbar .primary").click();
  slow = false;
  await p.waitForTimeout(1000);
  assert.equal(await current.locator("tbody tr").count(), 5);
  assert.equal(await current.getByText("Late result").count(), 0);
  denied = true;
  await p.keyboard.press("Control+Enter");
  await current.getByText(/Access denied/).waitFor();
  denied = false;
  const second = await launch(await context.newPage(), "contoso");
  await button(second, "Saved").click();
  assert.equal(
    await second.locator("dialog").getByText("Saved sample").count(),
    0,
  );
  mismatch = true;
  const before = calls;
  await p.bringToFront();
  await p.keyboard.press("Control+Enter");
  await p.getByText(/Source disconnected/).waitFor();
  assert.equal(before, calls);
  mismatch = false;
  await click("Reconnect");
  await p.getByText(/Source disconnected/).waitFor({ state: "hidden" });
  await run();
  assert.equal(await current.locator("tbody tr").count(), 5);
  await page.close();
  await p.getByText(/Source disconnected/).waitFor();
  assert.equal(await current.locator("tbody tr").count(), 0);
  console.log(
    "Cancellation, stale response, reconnect and source closure passed",
  );
  assert.deepEqual(errors, []);
  console.log(
    "XML preservation, grouped count, 403, organization and identity isolation passed",
  );
} finally {
  await context.close();
}
