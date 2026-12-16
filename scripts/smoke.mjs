import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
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
  const { serialize } = await vite.ssrLoadModule("/src/find/export.ts");
  const { parse, compile } = await vite.ssrLoadModule("/src/find/query.ts");
  await vite.close();
  const serviceTeam = {
    name: "sample_serviceteam",
    schema: "sample_ServiceTeam",
    set: "sample_serviceteams",
    key: "sample_serviceteamid",
    primary: "sample_name",
    label: "Customer service and technical support team",
  };
  const teamLabel = "Группа обслуживания клиентов и технической поддержки";
  const longTable = {
    name: "sample_customer_communication_preferences_and_compliance_settings_for_marketing_campaigns",
    schema: "sample_MarketingConsentArchive",
    set: "sample_consentarchives",
    primary: "sample_name",
    key: "sample_consentarchiveid",
    label:
      "(Deprecated) Customer communication preferences and compliance settings for marketing campaigns",
  };
  const tables = [
    f.account,
    f.contact,
    f.user,
    f.phonecall,
    serviceTeam,
    longTable,
    ...Array.from({ length: 125 }, (_, i) => ({
      ...serviceTeam,
      name: "test_table_" + i,
      schema: "TestTable" + i,
      set: "test_tables_" + i,
      label: "Test table " + String(i).padStart(3, "0"),
    })),
  ];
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
  const excelRequests = [];
  let failExcel = false;
  let omitChecksum = false;
  let additionalColumn = "none";
  let nativeBytes;
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === "chrome-extension:") return route.continue();
    const op = url.pathname.split("/").at(-1);
    assert(
      ["northwind.crm.dynamics.com", "contoso.crm.dynamics.com"].includes(
        url.hostname,
      ),
    );
    if (op === "ExportToExcel") {
      assert.equal(route.request().method(), "POST");
      const body = route.request().postDataJSON();
      excelRequests.push(body);
      if (failExcel) return route.fulfill({ status: 403 });
      const ids = [...body.FetchXml.matchAll(/<value>([^<]+)<\/value>/g)].map(
        (m) => m[1],
      );
      if (!ids.length) ids.push(f.id(1), f.id(2), f.id(3));
      const layoutFields = [
        ...body.LayoutXml.matchAll(/<cell name="([^"]+)"/g),
      ].map((m) => m[1]);
      const zip = unzipSync(
        serialize(
          ids.map((id, i) => ({
            Record: id,
            Checksum: omitChecksum ? "" : "synthetic" + i,
            Modified: 46000 + i,
            ...Object.fromEntries(
              layoutFields.map((field) => [
                field === "fullname"
                  ? "Full Name"
                  : field === "emailaddress1"
                    ? "Email"
                    : field,
                field.includes(".") && id === f.id(3) ? "" : field + "-" + i,
              ]),
            ),
            ...(additionalColumn === "visible"
              ? { "Business Phone": "555-0000" }
              : {}),
            ...(additionalColumn === "hidden" ? { Helper: "internal" } : {}),
          })),
          "xlsx",
        ),
      );
      const path = "xl/worksheets/sheet1.xml";
      zip[path] = strToU8(
        strFromU8(zip[path])
          .replace(/ r="[^"]+"/g, "")
          .replace(
            "<sheetData>",
            '<cols><col min="1" max="3" hidden="1"/>' +
              (additionalColumn === "hidden"
                ? '<col min="5" max="5" hidden="true"/>'
                : "") +
              "</cols><sheetData>",
          ),
      );
      nativeBytes = Buffer.from(zipSync(zip));
      return route.fulfill({
        json: { ExcelFile: nativeBytes.toString("base64") },
      });
    }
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
          ObjectTypeCode: i + 1,
          DisplayName: label(
            a.label,
            ["Организации", "Контакты", "Пользователи", "Звонки", teamLabel][
              i
            ] || a.label,
          ),
        })),
      );
    if (
      ["savedqueries", "userqueries"].includes(op) &&
      url.searchParams.get("$filter")?.includes("'contact'")
    ) {
      const system = op === "savedqueries";
      return list([
        {
          name: system ? "Contacts with email" : "My contact list",
          savedqueryid: system ? f.id(41) : undefined,
          fetchxml:
            `<fetch version="1.0" output-format="xml-platform" mapping="logical" ${system ? "savedqueryid" : "userqueryid"}="${f.id(system ? 41 : 42)}">` +
            '<entity name="contact"><attribute name="fullname"/><order attribute="fullname" descending="false"/><attribute name="emailaddress1"/>' +
            '<filter type="and"><condition attribute="emailaddress1" operator="not-null"/></filter></entity></fetch>',
        },
      ]);
    }
    if (op === "savedqueries")
      return list(f.views.map((v) => ({ name: v.name, fetchxml: v.xml })));
    if (op === "userqueries") return list([]);
    const t =
      tables.find(
        (a) => url.pathname.includes("'" + a.name + "'") || op === a.set,
      ) || f.account;
    const attributes = (lang) =>
      t === f.contact
        ? [
            ...f.attributes(t, lang),
            {
              name: "createdby",
              label: lang === "ru" ? "Кем создано" : "Created by",
              type: "Lookup",
            },
            {
              name: "modifiedby",
              label: lang === "ru" ? "Кем изменено" : "Modified by",
              type: "Lookup",
            },
            {
              name: "sample_teamid",
              label: lang === "ru" ? "Группа поддержки" : "Support team",
              type: "Lookup",
            },
          ]
        : f.attributes(t, lang);
    const fields = attributes("en");
    if (op === "Attributes")
      return list(
        fields.map((a, i) => ({
          LogicalName: a.name,
          DisplayName: label(a.label, attributes("ru")[i].label),
          AttributeType: a.type,
          IsValidForUpdate: !["fullname", "createdon", t.key].includes(a.name),
        })),
      );
    if (op.endsWith("Metadata")) {
      if (op.endsWith(".PicklistAttributeMetadata"))
        assert(url.searchParams.get("$expand").includes("GlobalOptionSet"));
      return list(
        fields
          .filter(
            (a) =>
              op.endsWith("." + a.type + "AttributeMetadata") ||
              (a.type === "Owner" && op.endsWith(".LookupAttributeMetadata")),
          )
          .map((a) => ({
            LogicalName: a.name,
            DateTimeBehavior: { Value: a.behavior },
            Targets: a.targets,
            [a.type === "Picklist" ? "GlobalOptionSet" : "OptionSet"]: {
              Options:
                a.options?.map(([Value, n]) => ({
                  Value,
                  Label: label(
                    n,
                    f
                      .attributes(t, "ru")
                      .find((x) => x.name === a.name)
                      ?.options?.find((x) => x[0] === Value)?.[1] || n,
                  ),
                })) || [],
            },
          })),
      );
    }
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
            : t === f.contact
              ? [
                  {
                    SchemaName: "Contact_Phonecalls",
                    ReferencingEntity: "phonecall",
                    ReferencingAttribute: "regardingobjectid",
                    ReferencedAttribute: "contactid",
                  },
                ]
              : [],
        ManyToOneRelationships:
          t === f.contact
            ? [
                ["lk_contactbase_createdby", f.user, "createdby"],
                ["lk_contactbase_modifiedby", f.user, "modifiedby"],
                [
                  "sample_contact_customer_service_and_technical_support_team",
                  serviceTeam,
                  "sample_teamid",
                ],
                ["contact_customer_accounts", f.account, "parentcustomerid"],
              ].map(([SchemaName, target, ReferencingAttribute]) => ({
                SchemaName,
                ReferencingAttribute,
                ReferencedEntity: target.name,
                ReferencedAttribute: target.key,
              }))
            : [],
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
    const result = f.simulate(
      t,
      q,
      index,
      size,
      t === f.contact
        ? f
            .records(t)
            .slice(0, 3)
            .map((row, i) =>
              i === 2 ? { ...row, parentcustomerid: null } : row,
            )
        : undefined,
    );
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
  // Isolate copy checks from the operating system clipboard.
  const mockClipboard = async (tab) =>
    tab.evaluate(() => {
      window.testCopies = [];
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text) => {
            if (window.denyCopy)
              throw new DOMException("Denied", "NotAllowedError");
            window.testCopies.push(text);
          },
        },
      });
    });
  await mockClipboard(p);
  const copied = (tab) => tab.evaluate(() => window.testCopies.at(-1));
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
  const catalog = p.locator(".picklist.stacked");
  const longRow = catalog
    .locator("button")
    .filter({ hasText: longTable.label });
  await longRow.waitFor();
  assert.equal(await longRow.locator("small").innerText(), longTable.name);
  assert(
    await longRow.evaluate((row) =>
      [...row.children].every(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          el.scrollHeight <= el.clientHeight,
      ),
    ),
  );
  await catalog.screenshot({ path: "docs/images/table-picker.png" });
  await catalog.locator("div").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await catalog.getByText("Test table 124", { exact: true }).waitFor();
  await catalog.locator("input").fill("MarketingConsentArchive");
  assert.equal(await catalog.locator("button").count(), 1);
  await longRow.waitFor();
  await catalog.locator("input").fill("account");
  await catalog.getByText("Accounts", { exact: true }).click();
  await click("View");
  await p.locator(".picklist button").last().click();
  await p.locator(".condition").first().waitFor();
  await run();
  await shot("workspace");
  const firstRow = p.locator("tbody tr").first();
  const secondRow = p.locator("tbody tr").nth(1);
  await firstRow.getByRole("checkbox").check();
  await secondRow.getByRole("checkbox").check();
  assert.equal(await p.locator(".resultsbar").getByText(/IDs/).count(), 0);
  const firstLink = await firstRow.locator("a.cell").getAttribute("href");
  const otherLink = await secondRow.locator("a.cell").getAttribute("href");
  assert.notEqual(firstLink, otherLink);
  await button(firstRow, "Copy GUID").click();
  assert.equal(await copied(p), new URL(firstLink).searchParams.get("id"));
  await button(secondRow, "Copy record link").click();
  assert.equal(await copied(p), otherLink);
  assert.equal(
    await secondRow.locator(".record-tools a").getAttribute("href"),
    otherLink,
  );
  const queryCount = calls;
  await button(p, "Copy field name · address1_city").click();
  assert.equal(await copied(p), "address1_city");
  assert.equal(queryCount, calls);
  await p.evaluate(() => (window.denyCopy = true));
  await button(secondRow, "Copy GUID").click();
  await p.getByRole("dialog", { name: "Could not copy" }).waitFor();
  await p.keyboard.press("Escape");
  await p.evaluate(() => (window.denyCopy = false));
  assert.equal(await copied(p), "address1_city");
  await click("Export");
  assert.equal(
    await p.locator('dialog select[aria-label="Scope"]').inputValue(),
    "selected",
  );
  await p.keyboard.press("Escape");
  await firstRow.getByRole("checkbox").uncheck();
  await secondRow.getByRole("checkbox").uncheck();
  await firstRow.locator("button.cell").first().click();
  await p.locator("dialog code").first().waitFor();
  await p.keyboard.press("Escape");
  assert.equal(
    await p.locator(".condition").first().getByLabel("Value").innerText(),
    "Active (0)",
  );
  await click("OData");
  assert((await p.locator("dialog code").innerText()).includes("LastXDays"));
  await p.keyboard.press("Escape");
  await click("Group");
  await p.locator(".nested").getByText("Condition", { exact: true }).click();
  await p.locator(".nested .condition").waitFor();
  await p.locator(".sub > .actions button").last().click();
  await p.locator(".toolbar .bordered").click();
  await button(
    p.locator(".column-config"),
    "Copy field name · revenue",
  ).click();
  assert.equal(await copied(p), "revenue");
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
  await p.locator(".toolbar .bordered").click();
  assert.equal(await p.getByRole("tooltip").count(), 0);
  await button(p, "Как работает удаление повторов").hover();
  await p.getByRole("tooltip").getByText("Distinct").waitFor();
  await shot("columns-ru");
  await p.keyboard.press("Escape");
  assert.equal(await p.getByRole("tooltip").count(), 0);
  assert.equal(await p.locator("dialog").count(), 1);
  assert.equal(await p.locator(".distinct input").isChecked(), false);
  await click("Итоги");
  await click("Добавить группировку");
  await p.locator(".picklist button").filter({ hasText: "ownerid" }).click();
  await click("Добавить расчёт");
  await p.locator(".picklist button").filter({ hasText: "revenue" }).click();
  await shot("summary-ru");
  await click("Готово");
  await run();
  assert.equal(await p.locator("tbody tr").count(), 5);
  assert(seen.at(-1).includes('aggregate="sum"'));
  assert(
    Number(
      await p.locator("tbody tr").first().locator("td").last().innerText(),
    ) > 100000,
  );
  await click("OData");
  await p
    .locator(".conversion")
    .getByText(/рассчитывает итоги/)
    .waitFor();
  await shot("odata-ru");
  await p.keyboard.press("Escape");
  await p.locator(".toolbar .bordered").click();
  await click("Отдельные записи");
  await click("Готово");
  await run();
  assert.equal(await p.locator("tbody tr").count(), 25);
  await click("Сохранить");
  await shot("save-ru");
  await click("Отмена");
  await p.locator(".switch input").click();
  const chooseMode = async (label) =>
    p.locator(".value-modes label").filter({ hasText: label }).click();
  const checkedMode = () =>
    p.locator(".value-modes input:checked").inputValue();
  assert.equal(await checkedMode(), "formatted");
  await chooseMode("Оба вида");
  assert.equal(await checkedMode(), "both");
  await firstRow.locator(".cell small").first().waitFor();
  await chooseMode("Исходные");
  assert.equal(await checkedMode(), "raw");
  assert.equal(await firstRow.locator(".cell small").count(), 0);
  await shot("raw");
  await p.setViewportSize({ width: 740, height: 720 });
  await shot("narrow");
  await click("Настройки");
  await p.locator("dialog select").first().selectOption("en");
  await p.locator("dialog select").last().selectOption("light");
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 1920, height: 1080 });
  await p.locator(".switch input").click();
  assert.equal(await checkedMode(), "raw");
  await chooseMode("Formatted");
  await click("FetchXML");
  const area = p.locator("article:visible textarea");
  await area.fill(
    '<fetch><entity name="account"><attribute name="name"/><filter><condition attribute="category" operator="eq" value="0"/></filter></entity></fetch>',
  );
  await click("Filters");
  await p
    .locator(".condition")
    .getByText("Customer (0)", { exact: true })
    .click();
  await p
    .locator(".picklist")
    .getByText("Partner (1)", { exact: true })
    .click();
  await click("FetchXML");
  assert((await area.inputValue()).includes('value="1"'));
  await area.fill(
    '<fetch savedqueryid="example"><entity name="account"><attribute name="name"/><filter><condition attribute="createdon" operator="olderthan-x-months" value="6"/><condition attribute="statecode" operator="in"><value>0</value><value>1</value></condition></filter></entity></fetch>',
  );
  assert(!(await area.inputValue()).includes("savedqueryid"));
  await click("Filters");
  await p
    .locator(".choice-list")
    .getByText("Active (0)", { exact: true })
    .waitFor();
  await p
    .locator(".choice-list")
    .getByText("Inactive (1)", { exact: true })
    .waitFor();
  await click("OData");
  assert(
    decodeURIComponent(await p.locator("dialog code").innerText()).includes(
      "OlderThanXMonths(PropertyName='createdon',PropertyValue=6)",
    ),
  );
  await p.keyboard.press("Escape");
  await click("FetchXML");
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
  await chooseMode("Both");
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
  await p.locator("td a.cell").first().click();
  const opened = await record;
  assert(
    opened
      .url()
      .includes("northwind.crm.dynamics.com/main.aspx?pagetype=entityrecord"),
  );
  await opened.close();
  const iconTab = context.waitForEvent("page");
  await p.locator(".record-tools a").first().click();
  const viaIcon = await iconTab;
  assert.equal(viaIcon.url(), opened.url());
  await viaIcon.close();
  await click("Save");
  await p.locator(".decision input").fill("Saved sample");
  await button(p.locator(".decision"), "Save").click();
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
  assert.equal(await current.locator("td .copy-action").count(), 0);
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
  await mockClipboard(second);
  await button(second, "Saved").click();
  assert.equal(
    await second.locator("dialog").getByText("Saved sample").count(),
    0,
  );
  await second.keyboard.press("Escape");
  await button(second, "Table").click();
  await second
    .locator(".picklist button")
    .filter({ hasText: "Contacts" })
    .click();
  for (const [label, attr] of [
    ["Contacts with email", "savedqueryid"],
    ["My contact list", "userqueryid"],
  ]) {
    await button(second, "View").click();
    await second.locator(".picklist button").filter({ hasText: label }).click();
    if (attr === "userqueryid")
      await button(second.locator(".decision"), "Replace").click();
    await second.locator(".condition").first().waitFor();
    assert.equal(await second.locator("tbody tr").count(), 0);
    assert.equal(await button(second, "Filters").isEnabled(), true);
    await button(second, "FetchXML").click();
    const text = await second.locator("textarea").inputValue();
    assert(!text.includes(attr) && text.includes("\n  <entity"));
    assert.equal(await second.locator(".query .warn").count(), 0);
    await button(second, "Filters").click();
    await second.keyboard.press("Control+Enter");
    await second.locator("tbody tr").first().waitFor();
    assert(!seen.at(-1).includes(attr));
    assert(seen.at(-1).includes('operator="not-null"'));
  }
  console.log(
    "Compact system and personal views opened in Filters and ran successfully",
  );
  assert.equal(await second.locator("tbody tr").count(), 3);
  await button(second, "Settings").click();
  await second.locator("dialog select").first().selectOption("ru");
  await second.keyboard.press("Escape");
  await button(second, "Связанная таблица").click();
  const choices = second.locator(".picklist.stacked");
  const longLabel = choices.getByText(teamLabel, { exact: true });
  await longLabel.waitFor();
  assert(
    await longLabel.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
    ),
  );
  assert.equal(
    await choices.getByText("Пользователи", { exact: true }).count(),
    2,
  );
  await choices.screenshot({ path: "docs/images/relationship-picker-ru.png" });
  await choices.locator("input").fill("lk_contactbase_modifiedby");
  assert.equal(await choices.locator("button").count(), 1);
  assert((await choices.innerText()).includes("Кем изменено"));
  await choices.locator("input").fill("phonecall");
  await second
    .locator(".picklist button")
    .filter({ hasText: "Звонки" })
    .click();
  await second
    .locator(".relationship-info")
    .getByText(/В отношении/)
    .waitFor();
  const mode = second.getByLabel("Связанные записи", { exact: true });
  assert.equal(await mode.inputValue(), "exists");
  const checkCalls = async (kind, count) => {
    await mode.selectOption(kind);
    await second.keyboard.press("Control+Enter");
    await second
      .locator("tbody tr")
      .nth(count - 1)
      .waitFor();
    await second.waitForTimeout(200);
    assert.equal(await second.locator("tbody tr").count(), count);
    assert(
      seen
        .at(-1)
        .includes(
          'link-type="' + (kind === "exclude" ? "not any" : kind) + '"',
        ),
    );
    assert(seen.at(-1).includes('from="regardingobjectid" to="contactid"'));
  };
  await checkCalls("exists", 2);
  await second.screenshot({ path: "docs/images/related-ru.png" });
  await second.locator(".toolbar .bordered").click();
  await button(second, "Добавить столбец").click();
  assert.equal(
    await second
      .locator(".picklist button")
      .filter({ hasText: "Звонки" })
      .count(),
    0,
  );
  await second.keyboard.press("Escape");
  await second.keyboard.press("Escape");
  await checkCalls("exclude", 1);
  assert(seen.at(-1).includes('<filter type="and">'));
  await second.screenshot({ path: "docs/images/exclude-ru.png" });
  await button(second, "Условие для «Звонки»").click();
  const local = second.locator(".related .condition");
  await button(local, "Поле").click();
  await second.locator(".picklist button").filter({ hasText: "Тема" }).click();
  await local.getByLabel("Оператор").selectOption("eq");
  await local.getByLabel("Значение").fill("Follow-up 1");
  await checkCalls("exclude", 2);
  assert(seen.at(-1).includes('value="Follow-up 1"'));
  await local.getByTitle("Удалить").click();
  await checkCalls("exclude", 1);
  await button(second, "FetchXML").click();
  assert(
    (await second.locator("textarea").inputValue()).includes(
      'link-type="not any"',
    ),
  );
  await button(second, "Фильтры").click();
  assert.equal(await mode.inputValue(), "exclude");
  await mode.selectOption("exists");
  await button(second, "Выбрать столбцы").click();
  await second.locator(".source-note").waitFor();
  await button(second, "Добавить столбец").click();
  const selected = second
    .locator(".picklist button")
    .filter({ hasText: "Тема" });
  await selected.waitFor();
  assert.equal(
    await second
      .locator(".picklist button")
      .filter({ hasText: "Полное имя" })
      .count(),
    0,
  );
  await second.screenshot({ path: "docs/images/related-fields-ru.png" });
  await selected.click();
  await button(second, "Отмена").click();
  assert.equal(await mode.inputValue(), "exists");
  await button(second, "Выбрать столбцы").click();
  await button(second, "Добавить столбец").click();
  await selected.click();
  await button(second, "Готово").click();
  assert.equal(await mode.inputValue(), "inner");
  await checkCalls("inner", 6);
  await button(second, "Экспорт").click();
  await button(second, "Для импорта в Dynamics").click();
  assert(await button(second, "Скачать XLSX").isDisabled());
  await second
    .getByRole("alert")
    .filter({ hasText: /Связь может повторять записи/ })
    .waitFor();
  await second.screenshot({ path: "docs/images/export-join-ru.png" });
  await second.keyboard.press("Escape");
  await second.getByText("Follow-up 1", { exact: true }).waitFor();
  await second.getByText("Звонки · Тема", { exact: true }).waitFor();
  await second.screenshot({ path: "docs/images/related-results-ru.png" });
  await mode.selectOption("exclude");
  await button(second, "Отмена").click();
  assert.equal(await mode.inputValue(), "inner");
  await mode.selectOption("exclude");
  await button(second, "Убрать и переключить").click();
  await checkCalls("exclude", 1);
  assert(!seen.at(-1).includes('attribute name="subject"'));
  await checkCalls("outer", 7);
  await second.locator(".post-filters summary").click();
  await button(second, "Условие для результата").click();
  const afterJoin = second.locator(".post-filters .condition");
  await button(afterJoin, "Поле").click();
  await second
    .locator(".picklist button")
    .filter({ hasText: "В отношении" })
    .click();
  await afterJoin.getByLabel("Оператор").selectOption("null");
  await checkCalls("outer", 1);
  assert(
    seen
      .at(-1)
      .includes(
        'entityname="phonecall1" attribute="regardingobjectid" operator="null"',
      ),
  );
  await afterJoin.getByTitle("Удалить").click();
  await checkCalls("outer", 7);
  await second.locator(".toolbar .bordered").click();
  await button(second, "Связанная таблица · Звонки").click();
  await button(second, "Добавить столбец").click();
  await second.locator(".picklist button").filter({ hasText: "Тема" }).click();
  await button(second, "Готово").click();
  assert.equal(await mode.inputValue(), "outer");
  await button(second, "Изменить псевдоним FetchXML").click();
  await second.locator(".decision input").fill("calls");
  await button(second, "Применить").click();
  await checkCalls("inner", 6);
  assert(seen.at(-1).includes('alias="calls"'));
  await second.getByText("Follow-up 1", { exact: true }).waitFor();
  await second
    .locator(".link-head > .actions")
    .getByTitle("Дублировать")
    .click();
  await second.locator(".related").last().locator(".choose-related").click();
  const sourcePicker = second.getByLabel("Выбрать связанную таблицу");
  assert.equal(await sourcePicker.inputValue(), "calls_2");
  await button(second, "Итоги").click();
  await button(second, "Добавить расчёт").click();
  await selected.click();
  await second
    .locator(".column-item")
    .getByText("calls_2.subject", { exact: true })
    .waitFor();
  await button(second, "Отмена").click();
  console.log(
    "Three contacts, six calls: filter only 2, no match 1, inner 6, outer 7",
  );
  await button(second, "Очистить фильтры").click();
  await second.keyboard.press("Control+Enter");
  await second
    .locator("tbody tr")
    .filter({ hasText: "contact2@example.com" })
    .waitFor();
  const openLookup = async () => {
    await second.locator(".toolbar .bordered").click();
    await button(second, "Поля по ссылке (Lookup)").click();
    await second.locator(".picklist.stacked").waitFor();
    assert.equal(
      await second
        .locator(".picklist button")
        .filter({ hasText: "→ systemuser" })
        .count(),
      2,
    );
    await second.screenshot({ path: "docs/images/lookup-picker-ru.png" });
    await second
      .locator(".picklist button")
      .filter({ hasText: "parentcustomerid → account" })
      .click();
  };
  const addLookupField = async (name) => {
    await button(second, "Добавить столбец").click();
    await second.locator(".picklist button").filter({ hasText: name }).click();
  };
  await openLookup();
  await addLookupField("address1_city");
  await button(second, "Итоги").click();
  await button(second, "Добавить группировку").click();
  await second
    .locator(".picklist button")
    .filter({ hasText: "address1_city" })
    .click();
  await second
    .locator(".column-item")
    .getByText("account.address1_city", { exact: true })
    .waitFor();
  await button(second, "Отдельные записи").click();
  await second
    .locator(".column-item")
    .getByText("account.address1_city", { exact: true })
    .waitFor();
  await button(second, "Отмена").click();
  await button(second, "FetchXML").click();
  assert(
    !(await second.locator("textarea").inputValue()).includes("link-entity"),
  );
  await button(second, "Фильтры").click();
  await openLookup();
  await addLookupField("Название организации");
  await addLookupField("address1_city");
  await second.screenshot({ path: "docs/images/lookup-columns-ru.png" });
  await button(second, "Готово").click();
  assert.equal(await second.locator(".related").count(), 0);
  await button(second, "Очистить фильтры").click();
  await button(second, "FetchXML").click();
  const lookupXml = await second.locator("textarea").inputValue();
  assert.equal(lookupXml.match(/<link-entity /g)?.length, 1);
  assert(
    lookupXml.includes('name="account" from="accountid" to="parentcustomerid"'),
  );
  assert(lookupXml.includes('link-type="outer"'));
  assert(!lookupXml.includes("<filter"));
  await second.locator("textarea").fill(lookupXml + "\n");
  await button(second, "Фильтры").click();
  assert.equal(await second.locator(".related").count(), 0);
  await second.keyboard.press("Control+Enter");
  await second
    .locator("td")
    .getByText("Alpine Studio", { exact: true })
    .waitFor();
  assert.equal(await second.locator("tbody tr").count(), 3);
  assert.equal(
    await second
      .locator("tbody tr")
      .filter({ hasText: "contact2@example.com" })
      .locator("td")
      .last()
      .innerText(),
    "—",
  );
  await second.screenshot({ path: "docs/images/lookup-results-ru.png" });
  const openExcel = async () => {
    await button(second, "Экспорт").click();
    await button(second, "Для импорта в Dynamics").click();
  };
  await openExcel();
  await second.locator('dialog select[aria-label="Scope"]').selectOption("all");
  assert.equal(await second.locator(".export-fields li").count(), 4);
  assert.equal(await second.locator(".export-fields .editable").count(), 1);
  await second
    .locator(".export-fields li")
    .filter({ hasText: "Полное имя" })
    .getByText("Для справки")
    .waitFor();
  await second
    .locator(".export-fields li")
    .filter({ hasText: "Электронная почта" })
    .getByText("Можно менять")
    .waitFor();
  await second.screenshot({ path: "docs/images/export-dynamics-ru.png" });
  const getExcel = async () => {
    const event = second.waitForEvent("download", { timeout: 6000 });
    await button(second, "Скачать XLSX").click();
    const file = await event;
    assert.equal(file.suggestedFilename(), "contact-dynamics.xlsx");
    return strFromU8(
      unzipSync(fs.readFileSync(await file.path()))["xl/worksheets/sheet1.xml"],
    );
  };
  const allContacts = await getExcel();
  assert.equal(allContacts.match(/<row>/g).length, 4);
  assert(allContacts.includes('hidden="1"'));
  assert(
    allContacts.includes("fullname-0") &&
      allContacts.includes("address1_city-0"),
  );
  assert(!allContacts.includes("address1_city-2"));
  assert.equal(excelRequests.length, 1);
  const payload = excelRequests[0];
  assert.equal(payload.View.savedqueryid, f.id(41));
  assert(
    payload.LayoutXml.includes('object="2"') &&
      payload.LayoutXml.includes('id="contactid"'),
  );
  for (const field of [
    "fullname",
    "emailaddress1",
    "wb_lookup_parentcustomerid_account.name",
    "wb_lookup_parentcustomerid_account.address1_city",
  ]) {
    assert(payload.LayoutXml.includes('<cell name="' + field + '"'));
  }
  assert(payload.FetchXml.includes('<link-entity name="account"'));
  assert(payload.FetchXml.includes('link-type="outer"'));
  assert(!payload.FetchXml.includes("page="));
  await openExcel();
  assert.equal(
    await second.locator('dialog select[aria-label="Scope"]').inputValue(),
    "page",
  );
  const pageFile = await getExcel();
  assert(
    pageFile.includes("fullname-0") && pageFile.includes("address1_city-0"),
  );
  assert(
    excelRequests.at(-1).FetchXml.includes('<attribute name="address1_city"'),
  );
  assert.equal(excelRequests.at(-1).FetchXml.match(/<value>/g).length, 3);
  const chosenContact = second.locator("tbody tr").nth(1);
  const chosenId = new URL(
    await chosenContact.locator("a.cell").getAttribute("href"),
  ).searchParams.get("id");
  await chosenContact.getByRole("checkbox").check();
  await openExcel();
  failExcel = true;
  await button(second, "Скачать XLSX").click();
  await second
    .locator(".export-warning")
    .filter({ hasText: "право на экспорт" })
    .waitFor();
  failExcel = false;
  const selection = await getExcel();
  assert.equal(selection.match(/<row>/g).length, 2);
  assert(
    selection.includes("wb_lookup_parentcustomerid_account.address1_city"),
  );
  assert(excelRequests.at(-1).FetchXml.includes('link-type="outer"'));
  assert(chosenId && selection.includes(chosenId));
  assert(excelRequests.at(-1).FetchXml.includes('operator="in"'));
  console.log(
    "Dynamics workbook, read-only and lookup columns, join guard, selected IDs and export permission passed",
  );
  await button(second, "Скопировать имя поля · address1_city").click();
  assert.equal(await copied(second), "address1_city");
  await second.locator(".toolbar .bordered").click();
  for (let n = 0; n < 2; n++)
    await second.locator(".column-item").last().getByTitle("Удалить").click();
  await button(second, "Готово").click();
  await button(second, "FetchXML").click();
  assert(
    !(await second.locator("textarea").inputValue()).includes("link-entity"),
  );
  console.log(
    "Lookup columns, cancellation, XML restoration, missing account and cleanup passed",
  );
  await second
    .locator("textarea")
    .fill(
      '<fetch><entity name="contact"><attribute name="fullname"/></entity></fetch>',
    );
  await button(second, "Фильтры").click();
  await second.keyboard.press("Control+Enter");
  await second.locator("tbody tr").nth(2).waitFor();
  await second.locator(".resultsbar .warn").waitFor({ state: "hidden" });
  await openExcel();
  assert.equal(await second.locator(".export-fields li").count(), 1);
  await second.locator('dialog select[aria-label="Scope"]').selectOption("all");
  additionalColumn = "hidden";
  const fullNameOnly = await getExcel();
  assert(
    fullNameOnly.includes("Helper") && fullNameOnly.includes("fullname-0"),
  );
  assert.equal(fullNameOnly.match(/<row>/g).length, 4);
  additionalColumn = "none";
  await button(second, "FetchXML").click();
  await second
    .locator("textarea")
    .fill(
      '<fetch><entity name="contact"><attribute name="emailaddress1"/><attribute name="fullname"/></entity></fetch>',
    );
  await button(second, "Фильтры").click();
  await second.keyboard.press("Control+Enter");
  const contactRow = second.locator("tbody tr").first();
  const primary = contactRow.locator("td").nth(2).locator("a.cell");
  await primary.waitFor();
  assert.equal(await contactRow.locator("td").nth(1).locator("a").count(), 0);
  assert.equal(
    await primary.getAttribute("href"),
    await contactRow.locator(".record-tools a").getAttribute("href"),
  );
  await second.setViewportSize({ width: 740, height: 720 });
  await openExcel();
  assert.equal(await second.locator(".export-fields li").count(), 2);
  assert.equal(
    await second.locator('dialog select[aria-label="Scope"]').inputValue(),
    "page",
  );
  omitChecksum = true;
  await button(second, "Скачать XLSX").click();
  await second
    .locator(".export-warning")
    .filter({ hasText: "контрольная сумма" })
    .waitFor();
  omitChecksum = false;
  additionalColumn = "visible";
  await button(second, "Скачать XLSX").click();
  const review = second.getByRole("dialog", {
    name: "Проверьте столбцы Excel",
  });
  await review.getByText(/Business Phone/).waitFor();
  await second.screenshot({ path: "docs/images/export-review-ru.png" });
  await button(review, "Назад").click();
  await review.waitFor({ state: "hidden" });
  await button(second, "Скачать XLSX").click();
  await review.getByText(/Business Phone/).waitFor();
  const countBeforeSave = excelRequests.length;
  const reviewedFile = second.waitForEvent("download", { timeout: 6000 });
  await button(review, "Сохранить исходный XLSX").click();
  const reviewed = await reviewedFile;
  assert.deepEqual(fs.readFileSync(await reviewed.path()), nativeBytes);
  assert.equal(excelRequests.length, countBeforeSave);
  console.log(
    "Full Name with hidden helper, visible column review, cancel and exact server file passed",
  );
  additionalColumn = "none";
  await openExcel();
  const contactsFile = await getExcel();
  assert.equal(contactsFile.match(/<row>/g).length, 4);
  assert(
    contactsFile.includes("fullname-0") &&
      contactsFile.includes("emailaddress1-0"),
  );
  console.log(
    "Three contacts on current page, Full Name and Email, missing checksum and retry passed",
  );
  const rowTop = (await contactRow.boundingBox()).y;
  await contactRow.getByRole("checkbox").check();
  await second.locator("footer").getByText("Выбрано · 1").waitFor();
  assert.equal((await contactRow.boundingBox()).y, rowTop);
  await second.screenshot({ path: "docs/images/row-actions-ru.png" });
  assert(
    await second
      .locator(".resultsbar")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  console.log(
    "Primary field links in a non-leading column and compact toolbar passed",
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
