import { fixture, testAdmin } from "./admin-fixture.mjs";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { createServer } from "node:https";
import { createHash, X509Certificate } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { unzipSync } from "fflate";

const version = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
const dir = fs.mkdtempSync(path.resolve("artifacts/forms-"));
for (const [file, data] of Object.entries(
  unzipSync(
    fs.readFileSync("artifacts/dataverse-workbench-v" + version + ".zip"),
  ),
)) {
  const target = path.resolve(dir, file);
  assert(target.startsWith(dir + path.sep));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, data);
}
// Chromium applies header rules after request interception. Use an actual
// loopback endpoint and trust only its throwaway certificate in this profile.
const host = "forms.crm.dynamics.com";
const exe = "C:/Program Files/Git/usr/bin/openssl.exe";
const pem = execFileSync(
  fs.existsSync(exe) ? exe : "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-subj",
    "/CN=" + host,
    "-days",
    "1",
    "-keyout",
    "-",
    "-out",
    "-",
  ],
  { stdio: ["ignore", "pipe", "pipe"] },
).toString();
const cert = pem.slice(pem.indexOf("-----BEGIN CERTIFICATE"));
const pin = createHash("sha256")
  .update(
    new X509Certificate(cert).publicKey.export({ type: "spki", format: "der" }),
  )
  .digest("base64");
const id = (n) => "00000000-1234-4567-89ab-" + String(n).padStart(12, "0");
const label = (Label) => ({ UserLocalizedLabel: { Label } });
const fields = [
  ["fullname", "Full Name", "String"],
  ["contactid", "Contact", "Uniqueidentifier"],
  ["emailaddress1", "Email", "String"],
  ["mobilephone", "Mobile Phone", "String"],
  ["parentcustomerid", "Company Name", "Customer"],
  [
    "preferredcontactmethodcode",
    "Preferred Method",
    "Picklist",
    ["Any", "Email", "Phone", "Fax"],
  ],
  ["donotemail", "Do Not Allow Emails", "Boolean", ["Allow", "Do Not Allow"]],
  ["statecode", "Status", "State", ["Active", "Inactive"]],
  ["statuscode", "Status Reason", "Status", ["Active", "Inactive"]],
  ["interests", "Interests", "Virtual", ["News", "Events", "Product updates"]],
  ["numberofchildren", "Number of Children", "Integer"],
].map(([LogicalName, name, AttributeType, values]) => {
  const Options = values?.map((name, Value) => ({ Label: label(name), Value }));
  return {
    LogicalName,
    DisplayName: label(name),
    AttributeType,
    AttributeTypeName: {
      Value:
        AttributeType === "Virtual"
          ? "MultiSelectPicklistType"
          : AttributeType + "Type",
    },
    ...(Options && {
      OptionSet:
        AttributeType === "Boolean"
          ? { FalseOption: Options[0], TrueOption: Options[1] }
          : { Options },
    }),
  };
});
const form = `<html><meta charset="utf-8"><style>body{font:14px Segoe UI,Arial;background:#f2f4f8;margin:20px;color:#26354a}main{width:560px;padding:22px;background:white;border-radius:10px}h1{font-size:20px;margin:0 0 16px}section{display:grid;grid-template-columns:195px 1fr;align-items:center;padding:8px 0;border-top:1px solid #eee}b{font-weight:400;background:#f5f5f5;padding:9px;border-radius:5px}</style><body><main><h1>Olivia Reed · Contact</h1><section><span data-id="emailaddress1-field-label">Email</span><b>olivia@example.test</b></section>
<section><label data-id="fullname-field-label">Full Name</label><b>Olivia Reed</b></section>
<section><label data-id="mobilephone-field-label">Mobile Phone</label><b>—</b></section>
<section><label data-id="parentcustomerid-field-label">Company Name</label><b>Northwind Traders</b></section>
<input disabled hidden></main><script>
const input=document.querySelector('input'), title=document.querySelector('span');
window.level='required';
const field={getName:()=>'emailaddress1',getUserPrivilege:()=>({canRead:true,canUpdate:true}),getRequiredLevel:()=>level,setRequiredLevel:s=>window.level=s};
const control={getAttribute:()=>field,getLabel:()=>title.textContent,setLabel:s=>title.textContent=s,getVisible:()=>!input.hidden,setVisible:x=>input.hidden=!x,getDisabled:()=>input.disabled,setDisabled:x=>input.disabled=x};
window.Xrm={Utility:{getPageContext:()=>({input:{pageType:"entityrecord",entityName:"contact",entityId:"{${id(1)}}"}})},Page:{data:{entity:{getId:()=>"{${id(1)}}",getEntityName:()=>"contact",getIsDirty:()=>!!window.dirty}},ui:{controls:{get:()=>[control,...["fullname","mobilephone","parentcustomerid"].map(name=>({getAttribute:()=>({getName:()=>name})}))]}}}};
</script></body></html>`;
let deny = true,
  ignoreEntra = false,
  ownerResponse = false,
  wrongIdentity = false;
const headersSeen = [];
const server = createServer({ key: pem, cert }, (req, res) => {
  const p = new URL(req.url, "https://" + host).pathname;
  const entra = req.headers.callerobjectid,
    legacy = req.headers.mscrmcallerid;
  if (entra || legacy) headersSeen.push([entra, legacy]);
  const caller = (!ignoreEntra && entra) || legacy;
  if (p === "/main.aspx") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(form);
    return;
  }
  res.setHeader("Content-Type", "application/json");
  function json(data) {
    res.end(JSON.stringify(data));
  }
  if (
    caller &&
    (deny || (entra && entra !== id(4)) || (legacy && legacy !== id(3)))
  ) {
    res.statusCode = 403;
    res.setHeader("x-ms-service-request-id", id(42));
    json({
      error: {
        code: "0x80040220",
        message:
          "Synthetic private details for test@example.test missing prvActOnBehalfOfAnotherUser",
      },
    });
    return;
  }
  const admin = fixture(p, req.url, id, res);
  if (admin) {
    json(admin);
    return;
  }
  if (p.endsWith("/WhoAmI"))
    json({
      OrganizationId: id(9),
      UserId:
        caller && !ownerResponse ? (wrongIdentity ? id(7) : id(3)) : id(2),
    });
  else if (p.endsWith("/systemusers") && req.url.includes("EqualUserId")) {
    const params = new URL(req.url, "https://" + host).searchParams;
    assert.equal(params.get("$select"), "systemuserid");
    assert.equal(
      params.get("$filter"),
      "Microsoft.Dynamics.CRM.EqualUserId(PropertyName='systemuserid')",
    );
    json({ value: [{ systemuserid: caller ? id(3) : id(2) }] });
  } else if (p.endsWith("/systemusers"))
    json({
      value: [
        {
          systemuserid: id(3),
          azureactivedirectoryobjectid: id(4),
          fullname: "Alex Morgan",
          internalemailaddress: "alex@example.test",
        },
      ],
    });
  else if (p.endsWith("/EntityDefinitions"))
    json({
      value: [
        {
          LogicalName: "contact",
          EntitySetName: "contacts",
          PrimaryNameAttribute: "fullname",
          PrimaryIdAttribute: "contactid",
          DisplayName: label("Contact"),
        },
      ],
    });
  else if (p.includes("/Attributes")) json({ value: fields });
  else if (p.includes("/EntityDefinitions("))
    json({
      OneToManyRelationships: [],
      ManyToOneRelationships: [],
      ManyToManyRelationships: [],
    });
  else if (p.endsWith("/contacts(" + id(1) + ")"))
    json({
      contactid: id(1),
      fullname: "Olivia Reed",
      emailaddress1: "olivia@example.test",
      _parentcustomerid_value: id(12),
      "_parentcustomerid_value@OData.Community.Display.V1.FormattedValue":
        "Northwind Traders",
      "_parentcustomerid_value@Microsoft.Dynamics.CRM.lookuplogicalname":
        "account",
      "_parentcustomerid_value@Microsoft.Dynamics.CRM.associatednavigationproperty":
        "parentcustomerid_account",
      preferredcontactmethodcode: 1,
      "preferredcontactmethodcode@OData.Community.Display.V1.FormattedValue":
        "Email",
      donotemail: false,
      "donotemail@OData.Community.Display.V1.FormattedValue": "Allow",
      numberofchildren: 0,
      statecode: 0,
      statuscode: 0,
      interests: "0,2",
    });
  else json({});
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
server.unref();
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  ignoreDefaultArgs: ["--disable-extensions"],
  locale: "ru-RU",
  args: [
    "--enable-unsafe-extension-debugging",
    "--disable-features=DisableLoadExtensionCommandLineSwitch",
    "--no-proxy-server",
    "--ignore-certificate-errors-spki-list=" + pin,
    "--host-resolver-rules=MAP " +
      host +
      " 127.0.0.1:" +
      server.address().port +
      ",MAP * ~NOTFOUND",
  ],
  viewport: { width: 1220, height: 810 },
});
try {
  const browser = await ctx.browser().newBrowserCDPSession();
  const extension = await browser.send("Extensions.loadUnpacked", {
    path: dir,
  });
  const page = ctx.pages()[0];
  const url = "https://" + host + "/main.aspx?appid=" + id(5);
  await page.goto(url);
  let sessionId,
    counter = 0;
  const pending = new Map();
  browser.on("Target.receivedMessageFromTarget", (event) => {
    const m = JSON.parse(event.message);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
  });
  async function send(method, params) {
    const n = ++counter;
    const promise = new Promise((resolve) => pending.set(n, resolve));
    await browser.send("Target.sendMessageToTarget", {
      sessionId,
      message: JSON.stringify({ id: n, method, params }),
    });
    const answer = await promise;
    if (answer.error || answer.result.exceptionDetails)
      throw Error(JSON.stringify(answer));
    return answer.result;
  }
  const run = async (expression) =>
    (await send("Runtime.evaluate", { expression, returnByValue: true })).result
      .value;
  async function wait(expr) {
    for (let i = 0; i < 60; i++) {
      if (await run("!!(" + expr + ")")) return;
      await page.waitForTimeout(100);
    }
    throw Error(expr + " · " + (await run("document.body.innerText")));
  }
  async function popup() {
    await page.bringToFront();
    const tabs = (
      await browser.send("Target.getTargets", { filter: [{ type: "tab" }] })
    ).targetInfos;
    const target = tabs.find((i) => i.url === page.url()) || tabs.at(-1);
    await browser.send("Extensions.triggerAction", {
      id: extension.id,
      targetId: target.targetId,
    });
    let pop;
    for (let n = 0; n < 30 && !pop; n++) {
      await page.waitForTimeout(100);
      pop = (await browser.send("Target.getTargets")).targetInfos.find((i) =>
        i.url.endsWith("popup.html"),
      );
    }
    assert(pop);
    ({ sessionId } = await browser.send("Target.attachToTarget", {
      targetId: pop.targetId,
    }));
    await wait(
      "document.querySelector('.tiles button:nth-child(4):enabled, .tiles button[aria-pressed=true]')",
    );
  }
  const click = async (selector) => {
    const expr = "document.querySelector(" + JSON.stringify(selector) + ")";
    await wait(expr + "?.matches(':enabled')");
    await run(expr + ".click()");
  };
  const tile = (n) => click(".tiles button:nth-child(" + n + ")");
  await popup();
  async function snap(name) {
    await page.waitForTimeout(300);
    const { data } = await send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
    });
    fs.writeFileSync(
      "docs/images/" + name + ".png",
      Buffer.from(data, "base64"),
    );
  }
  await click("header button");
  await run(
    "const lang=document.querySelector('select');lang.value='ru';lang.dispatchEvent(new Event('change',{bubbles:true}))",
  );
  await click("dialog button");
  await snap("launcher-ru");
  await tile(4);
  await wait("document.querySelector('.tiles button:nth-child(5):enabled')");
  assert.match(await page.locator("span").textContent(), /emailaddress1/);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text) => (window.copied = text) },
    });
    document.querySelector("[data-dvw-logical]").click();
  });
  assert.equal(await page.evaluate(() => window.copied), "emailaddress1");
  assert.match(await page.locator("span").textContent(), /Скопировано/);
  await page.locator("main").screenshot({ path: "docs/images/logical-ru.png" });
  await page.evaluate(
    () => (document.querySelector("span").textContent = "Email"),
  );
  await page.locator("span [data-dvw-logical]").waitFor({ timeout: 2000 });
  await tile(5);
  await wait("document.querySelector('.tiles button:nth-child(4):enabled')");
  assert.equal(await page.locator("span").textContent(), "Email");
  await tile(6);
  await wait("document.querySelector('.unlock[aria-pressed=true]')");
  assert.deepEqual(
    await page.evaluate(() => [input.disabled, input.hidden, level]),
    [false, false, "none"],
  );
  await tile(6);
  await wait("document.querySelector('.unlock[aria-pressed=false]')");
  assert.deepEqual(
    await page.evaluate(() => [input.disabled, input.hidden, level]),
    [true, true, "required"],
  );
  await run(
    "Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}})",
  );
  await tile(7);
  await wait("window.copied");
  assert.equal(
    await run("window.copied"),
    url + "&pagetype=entityrecord&etn=contact&id=" + id(1),
  );
  await tile(8);
  await click(".record-id button");
  await wait("window.copied==='" + id(1) + "'");
  console.log("Form actions and clipboard OK");
  const cdp = await ctx.newCDPSession(page);
  let root;
  async function within(expression) {
    const res = await cdp.send("Runtime.callFunctionOn", {
      objectId: root,
      functionDeclaration: "function(){return " + expression + "}",
      returnByValue: true,
      userGesture: true,
    });
    if (res.exceptionDetails)
      throw Error(res.exceptionDetails.exception?.description);
    return res.result.value;
  }
  async function ready(selector) {
    for (let i = 0; i < 50; i++) {
      if (
        await within("!!this.querySelector(" + JSON.stringify(selector) + ")")
      )
        return;
      await page.waitForTimeout(100);
    }
    throw Error(
      selector + " " + (await within("this.textContent.slice(0,350)")),
    );
  }
  async function inspect(n) {
    const count = ctx.pages().length;
    if (typeof n === "string") await click("[data-tool=" + n + "]");
    else await tile(n);
    await page
      .locator("#dv-workbench-inspector")
      .waitFor({ state: "attached", timeout: 5000 });
    assert.equal(ctx.pages().length, count);
    const tree = await cdp.send("DOM.getDocument", { pierce: true, depth: -1 });
    const nodeId = (
      await cdp.send("DOM.querySelector", {
        nodeId: tree.root.nodeId,
        selector: "#dv-workbench-inspector",
      })
    ).nodeId;
    const shadow = (
      await cdp.send("DOM.describeNode", { nodeId, depth: 1, pierce: true })
    ).node.shadowRoots[0];
    root = (
      await cdp.send("DOM.resolveNode", { backendNodeId: shadow.backendNodeId })
    ).object.objectId;
    await ready(
      typeof n === "string" ? ".ad-pane" : ".dv-property,.option-item",
    );
  }
  await page.evaluate(() => {
    window.dirty = true;
    input.value = "unsaved";
  });
  await inspect(2);
  assert.match(
    await within("this.textContent"),
    /_parentcustomerid_value_LogicalName/,
  );
  assert.match(
    await within("this.querySelector('.dv-property a').href"),
    /etn=account/,
  );
  await page.screenshot({ path: "docs/images/fields-ru.png" });
  await page.keyboard.press("Escape");
  await page
    .locator("#dv-workbench-inspector")
    .waitFor({ state: "detached", timeout: 3000 });
  assert.equal(await page.evaluate(() => input.value), "unsaved");
  await page.evaluate(() => (window.dirty = false));
  await testAdmin({ page, inspect, click, snap, within, ready, popup });
  await popup();
  await inspect(3);
  await within("this.querySelector('nav button:nth-child(2)').click()");
  await page.waitForTimeout(200);
  assert.equal(
    await within("this.querySelector('nav button:nth-child(2)').ariaCurrent"),
    "true",
  );
  assert.equal(
    await within(
      "this.querySelectorAll('.option-item[data-selected=true]').length",
    ),
    6,
  );
  await page.screenshot({ path: "docs/images/options-ru.png" });
  await within("this.querySelector('input[type=search]').focus()");
  await page.keyboard.type("Events");
  await page.waitForTimeout(200);
  assert.equal(await within("this.querySelectorAll('.option-item').length"), 3);
  const opened = ctx.waitForEvent("page", {
    predicate: (p) => p.url().includes("index.html"),
    timeout: 10000,
  });
  await within("this.querySelector('.dv-detach').click()");
  const inspector = await opened;
  inspector.setDefaultTimeout(7000);
  await inspector.locator(".option-item").first().waitFor();
  await inspector.locator(".inspector-tool").first().click();
  await inspector.getByText("Northwind Traders").waitFor();
  console.log(
    "Same-tab fields, labels, choice navigation, search and optional detach OK",
  );
  const other = await ctx.newPage();
  await other.goto(url + "&other=1");
  const who = (p) =>
    p.evaluate(
      async () => (await (await fetch("/api/data/v9.2/WhoAmI")).json()).UserId,
    );
  await popup();
  await tile(9);
  await click(".people button");
  await click(".switch-user .primary");
  await wait("document.querySelector('[role=alert]')");
  assert.equal(await who(page), id(2));
  const feedback = await run(
    "document.querySelector('[role=alert]').innerText",
  );
  assert.match(feedback, /prvActOnBehalfOfAnotherUser/);
  assert.match(feedback, /HTTP 403/);
  assert.match(feedback, /0x80040220/);
  assert.ok(feedback.includes(id(42)));
  assert.doesNotMatch(feedback, /test@example|Synthetic/);
  assert.deepEqual(headersSeen, [[id(4), undefined]]);
  await snap("delegation-error-ru");
  deny = false;
  wrongIdentity = true;
  await click(".switch-user .primary");
  await wait(
    "document.querySelector('[role=alert]')?.innerText.includes('другого пользователя')",
  );
  assert.equal(await who(page), id(2));
  assert.equal(headersSeen.length, 2);
  wrongIdentity = false;
  console.log(
    "Denied delegation and identity mismatch fail closed without alternate headers",
  );
  await page.evaluate(() => (window.dirty = true));
  await click(".switch-user .primary");
  await wait(
    "document.querySelector('[role=alert]')?.innerText.includes('изменения')",
  );
  await page.evaluate(() => (window.dirty = false));
  await click(".switch-user .primary");
  await page.locator("#dv-workbench-delegation").waitFor({ timeout: 8000 });
  await page.waitForTimeout(800);
  assert.equal(await who(page), id(3));
  assert.equal(await who(other), id(2));
  console.log("Verified delegated identity and isolation");
  if (
    !(await browser.send("Target.getTargets")).targetInfos.some((i) =>
      i.url.endsWith("popup.html"),
    )
  )
    await popup();
  await wait("document.querySelector('.acting button')");
  await wait("document.querySelector('.launch:enabled')");
  await snap("delegation-ru");
  await inspector.locator(".welcome").waitFor();
  await click(".acting button");
  await page
    .locator("#dv-workbench-delegation")
    .waitFor({ state: "detached", timeout: 8000 });
  await page.waitForTimeout(500);
  assert.equal(await who(page), id(2));
  if (
    (await browser.send("Target.getTargets")).targetInfos.some((i) =>
      i.url.endsWith("popup.html"),
    )
  )
    await wait(
      "document.querySelector('.launch:enabled') && !document.querySelector('.acting')",
    );
  console.log("Stopped delegation OK");
  // The server ignores CallerObjectId but supports the documented user ID header.
  ownerResponse = true;
  headersSeen.length = 0;
  if (
    !(await browser.send("Target.getTargets")).targetInfos.some((i) =>
      i.url.endsWith("popup.html"),
    )
  )
    await popup();
  await tile(9);
  await click(".people button");
  await click(".switch-user .primary");
  await page.locator("#dv-workbench-delegation").waitFor({ timeout: 8000 });
  await page.waitForTimeout(800);
  if (
    !(await browser.send("Target.getTargets")).targetInfos.some((i) =>
      i.url.endsWith("popup.html"),
    )
  )
    await popup();
  await wait(
    "document.querySelector('.acting button') && document.querySelector('.launch:enabled')",
  );
  assert.ok(
    headersSeen.length >= 4 &&
      headersSeen.every(([entra, legacy]) => entra === id(4) && !legacy),
  );
  assert.equal(await who(page), id(2));
  await click(".acting button");
  await page
    .locator("#dv-workbench-delegation")
    .waitFor({ state: "detached", timeout: 8000 });
  await page.waitForTimeout(600);
  console.log(
    "Current-user filter confirmed delegated reads despite an unchanged WhoAmI",
  );
  ownerResponse = false;
  ignoreEntra = true;
  headersSeen.length = 0;
  if (
    !(await browser.send("Target.getTargets")).targetInfos.some((i) =>
      i.url.endsWith("popup.html"),
    )
  )
    await popup();
  await tile(9);
  await click(".people button");
  await click(".switch-user .primary");
  await page.locator("#dv-workbench-delegation").waitFor({ timeout: 8000 });
  await page.waitForTimeout(900);
  assert.equal(await who(page), id(3));
  assert.deepEqual(headersSeen[0], [id(4), undefined]);
  assert.ok(
    headersSeen.length >= 4 &&
      headersSeen[1][0] === id(4) &&
      headersSeen
        .slice(2)
        .every(([entra, legacy]) => !entra && legacy === id(3)),
  );
  console.log("Verified MSCRMCallerID fallback in the source tab");
  await page.goto("https://" + host + "/outside");
  await page.waitForFunction(
    async (user) =>
      (await (await fetch("/api/data/v9.2/WhoAmI")).json()).UserId === user,
    id(2),
    { timeout: 5000 },
  );
  console.log("Navigation cleared delegation OK");
} finally {
  await ctx.close();
  server.close();
}
