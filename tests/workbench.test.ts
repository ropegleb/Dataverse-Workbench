import { describe, expect, it, vi, afterEach } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { account, attributes, demo, example, id } from "../src/fixtures";
import {
  compile,
  formatView,
  parse,
  validate,
  paged,
  odata,
  fresh,
  group,
  ops,
  type Query,
} from "../src/find/query";
import { page, supported, isolated } from "../src/bridge";
import { cell, serialize, project, protect } from "../src/find/export";
import { formatted, scope, target } from "../src/types";
import { available, tools } from "../src/registry";
import { version } from "../scripts/version.mjs";
const catalog = {
  account: { fields: attributes(account, "en"), relations: [] },
};
const filter = (field: string, value: string, op = "eq"): Query => ({
  ...fresh(account),
  filter: { logic: "and", items: [{ field, op, values: [value] }] },
});
describe("FetchXML", () => {
  it.each(["savedqueryid", "userqueryid"])(
    "opens a compact Dataverse view with %s but detaches the local query",
    (attribute) => {
      const xml =
        `<fetch version="1.0" output-format="xml-platform" mapping="logical" ${attribute}="${id(42)}">` +
        '<entity name="contact"><attribute name="fullname"/><order attribute="fullname" descending="false"/>' +
        '<attribute name="emailaddress1"/><filter type="and"><condition attribute="statecode" operator="eq" value="0"/></filter></entity></fetch>';
      const query = parse(xml).q!;
      expect(query).toMatchObject({
        name: "contact",
        columns: [{ name: "fullname" }, { name: "emailaddress1" }],
        orders: [{ key: "fullname", desc: false }],
        filter: { items: [{ field: "statecode", op: "eq", values: ["0"] }] },
      });
      query.orders[0].desc = true;
      const edited = compile(query);
      expect(edited).not.toContain(attribute);
      expect(formatView(xml)).not.toContain(attribute);
      expect(parse(edited).q).toEqual(query);
    },
  );
  it("does not treat unknown view clauses as presentation metadata", () => {
    const xml = `<fetch savedqueryid="${id(42)}" unknown="1"><entity name="contact"><attribute name="fullname"/></entity></fetch>`;
    expect(parse(xml)).toEqual({ name: "contact", reason: "unknown" });
  });
  it("formats a view without losing linked fields or changing list values", () => {
    const xml =
      `<fetch savedqueryid="${id(1)}"><entity name="contact"><attribute name="fullname"/>` +
      '<filter><condition attribute="fullname" operator="in"><value> A &amp; B </value><value>C</value></condition></filter>' +
      '<link-entity name="account" from="accountid" to="parentcustomerid" visible="false" link-type="outer" alias="company"><attribute name="name"/></link-entity></entity></fetch>';
    const formatted = formatView(xml);
    expect(formatted).toContain('\n  <entity name="contact">');
    expect(formatted).toContain("<value> A &amp; B </value>");
    const q = parse(formatted).q!;
    expect(q.links[0]).toMatchObject({ visible: "false", outer: true });
    expect(q.columns[1]).toMatchObject({ source: "company", name: "name" });
    expect(parse(compile(q))).toEqual(parse(xml));
  });
  it("preserves metacharacters and nested lists", () => {
    const q = filter("name", 'A "B" <&> \'\n');
    q.filter.items.push({
      logic: "or",
      items: [{ field: "statecode", op: "in", values: ["0", "1"] }],
    });
    const xml = compile(q);
    expect(xml).toContain("&quot;B&quot;");
    expect(compile(parse(xml).q!)).toBe(xml);
  });
  it("round trips outer intersect joins, linked values and post-join predicates", () => {
    const q = fresh(account);
    q.links.push({
      name: "team",
      alias: "sales",
      from: "teamid",
      to: "accountid",
      outer: true,
      via: { table: "membership", left: "a", right: "t" },
      links: [],
      filter: group(),
    });
    q.columns.push({ source: "sales", name: "name" });
    q.filter.items.push({
      entity: "sales",
      field: "name",
      op: "null",
      values: [],
    });
    q.orders.push({ key: "sales.name", desc: true });
    expect(compile(parse(compile(q)).q!)).toBe(compile(q));
    expect(() =>
      validate({ ...q, links: [...q.links, ...q.links] }, catalog),
    ).toThrow("Alias");
  });
  it.each([
    '<!DOCTYPE fetch SYSTEM "https://example.org">',
    '<!ENTITY secret "bad">',
    "<fetch>",
    '<fetch><entity name="account"></fetch>',
  ])("rejects %s", (x) => expect(() => parse(x)).toThrow());
  it.each([
    "<all-attributes/>",
    '<filter><condition attribute="x" operator="special"/></filter>',
    '<attribute name="name" unknown="a"/>',
    '<link-entity name="y"/>',
  ])("keeps unsupported XML outside builder %s", (x) => {
    const text =
      '<fetch><entity name="account"><attribute name="name"/>' +
      x +
      "</entity></fetch>";
    expect(parse(text).q).toBeUndefined();
    expect(parse(text).reason).toBeTruthy();
  });
  it("validates dates without rounding across midnight", () => {
    expect(() =>
      validate(filter("createdon", "2024-02-29T23:59:59-07:00", "ge"), catalog),
    ).not.toThrow();
    expect(() =>
      validate(filter("createdon", "2025-02-29", "on"), catalog),
    ).toThrow();
    expect(() =>
      validate(filter("createdon", "0", "last-x-days"), catalog),
    ).toThrow();
    expect(ops("Money")).toContain("between");
  });
  it.each([
    ["statecode", "0"],
    ["donotemail", "false"],
    ["revenue", "0"],
    ["accountid", id(33)],
  ])("accepts %s %s", (k, v) =>
    expect(() => validate(filter(k, v), catalog)).not.toThrow(),
  );
  it("rejects missing values and malformed IDs", () => {
    for (const [k, v] of [
      ["name", ""],
      ["accountid", "x"],
      ["revenue", "123,4"],
    ])
      expect(() => validate(filter(k, v), catalog)).toThrow();
  });
  it("groups and counts without adding the key", () => {
    const q: Query = {
      ...fresh(account),
      aggregate: true,
      columns: [
        { name: "ownerid", fn: "group", alias: "by_owner" },
        { name: "name", fn: "distinctcount", alias: "names" },
      ],
    };
    validate(q, catalog);
    expect(compile(parse(compile(q)).q!)).toBe(compile(q));
    expect(paged(compile(q), account, 1, 25)).not.toContain("accountid");
    expect(
      paged(compile({ ...fresh(account), distinct: true }), account, 1, 25),
    ).not.toContain("accountid");
  });
  it("encodes OData and refuses unrepresentable clauses", () => {
    const q = filter("name", "O'Neil + & #?");
    const url = odata("https://demo.example", account, q, catalog);
    expect(new URL(url).searchParams.get("$filter")).toBe(
      "(name eq 'O''Neil + & #?')",
    );
    expect(odata("", account, example, catalog)).toContain("LastXDays");
    expect(() =>
      odata("", account, { ...q, distinct: true }, catalog),
    ).toThrow();
  });
});
describe("read-only boundary", () => {
  it.each([
    "http://x.crm.dynamics.com/main.aspx",
    "https://bad.crm.dynamics.com.attacker.org/main.aspx",
    "https://x.crm.dynamics.com:444/main.aspx",
    "https://x.crm.dynamics.com/foo",
    "file:///main.aspx",
  ])("rejects %s", (x) => expect(supported(x)).toBe(false));
  it("allows regional apps and isolates storage", () => {
    expect(supported("https://demo.crm4.dynamics.com/main.aspx?appid=1")).toBe(
      true,
    );
    const a = {
      origin: "https://demo.example",
      user: "abc",
      org: "xyz",
      tab: 1,
    };
    expect(scope(a)).not.toBe(scope({ ...a, user: "other" }));
    expect(scope(a)).not.toBe(scope({ ...a, org: "other" }));
  });
  afterEach(() => vi.unstubAllGlobals());
  it("honors Retry-After, checks identity, uses GET and rejects unsafe sets", async () => {
    const env = {
      origin: "https://demo.crm.dynamics.com",
      user: id(1),
      org: id(2),
      tab: 1,
    };
    const who = { UserId: env.user, OrganizationId: env.org };
    const root = {};
    vi.stubGlobal("window", Object.assign(root, { top: root }));
    vi.stubGlobal("location", { origin: env.origin, pathname: "/main.aspx" });
    let attempts = 0;
    const fetch = vi.fn(async (url: string, options: RequestInit) => {
      expect(options.method ?? "GET").toBe("GET");
      if (!attempts++)
        return new Response(null, {
          status: 429,
          headers: { "Retry-After": "0" },
        });
      return Response.json(url.endsWith("WhoAmI") ? who : { value: [] });
    });
    vi.stubGlobal("fetch", fetch);
    const r = { op: "rows" as const, set: "accounts", xml: compile(example) };
    expect((await isolated(env, r, "1")).data.value).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(4);
    expect((await isolated(env, { ...r, set: "../foo" }, "2")).error).toBe(
      "Invalid name",
    );
    expect((await isolated({ ...env, user: id(3) }, r, "3")).error).toBe(
      "DISCONNECTED",
    );
  });
  it("decodes cookie twice, escapes it once, marks limited totals", () => {
    const raw = '<cookie page="1"><x last="&amp;"/></cookie>';
    const p = page({
      value: [],
      "@Microsoft.Dynamics.CRM.fetchxmlpagingcookie":
        '<cookie pagingcookie="' +
        encodeURIComponent(encodeURIComponent(raw)) +
        '"/>',
      "@Microsoft.Dynamics.CRM.totalrecordcount": 5000,
      "@Microsoft.Dynamics.CRM.totalrecordcountlimitexceeded": true,
    });
    expect(p).toMatchObject({
      cookie: raw,
      total: 5000,
      limited: true,
      more: true,
    });
    expect(paged(compile(example), account, 2, 10, p.cookie)).toContain(
      'paging-cookie="&lt;cookie',
    );
    expect(page({ value: [] }).total).toBeUndefined();
  });
  it("registers only available tools with all capabilities", async () => {
    const client = await demo();
    const second = {
      ...tools[0],
      id: "second",
      load: async () => ({ default: () => null }),
    };
    expect(available(client, [...tools, second])).toHaveLength(2);
    expect(
      available(client, [{ ...second, available: () => false }]),
    ).toHaveLength(0);
    expect(tools.map(t=>t.id)).toEqual(["find","fields","options"]);
  });
});
describe("local exports", () => {
  const row = {
    choice: 0,
    ["choice" + formatted]: "Active",
    flag: false,
    _ownerid_value: id(2),
    ["_ownerid_value" + target]: "team",
    code: "00012345678901234567",
    unsafe: '=HYPERLINK("x")',
  };
  it("retains raw codes, false, lookup type and labels", () => {
    expect(cell(row, "flag").raw).toBe(false);
    const r = project([row], ["choice", "ownerid"], "both");
    expect(JSON.parse(strFromU8(serialize(r, "json")))[0]).toMatchObject({
      choice: 0,
      "choice.formatted": "Active",
      ownerid: id(2),
      "ownerid.target": "team",
    });
  });
  it.each(["+cmd", " -cmd", "@cmd", "=cmd", "\tdata", "\rdata"])(
    "neutralizes %s in CSV",
    (x) => expect(protect(x)[0]).toBe("'"),
  );
  it("writes an OOXML package with text IDs and no formulas", () => {
    const data = unzipSync(serialize([row], "xlsx"));
    const sheet = strFromU8(data["xl/worksheets/sheet1.xml"]);
    expect(sheet).toContain("00012345678901234567");
    expect(sheet).not.toContain("<f>");
    expect(strFromU8(serialize([row], "csv"))).toContain("'=HYPERLINK");
  });
});
describe("version ordering", () => {
  it("orders previews and stable versions", () => {
    const names = [
      "v1.0.0-beta.1",
      "v1.0.0-beta.29999",
      "v1.0.0-rc.1",
      "v1.0.0",
      "v1.0.1-beta.1",
    ];
    const numbers = names.map((n) =>
      version(n)
        .version.split(".")
        .reduce((a, b) => a * 65536 + Number(b), 0),
    );
    expect(numbers.every((n, i) => !i || n > numbers[i - 1])).toBe(true);
    expect(version("v1.0.0").preview).toBe(false);
  });
  it.each([
    "1.0.0",
    "v1.02.3",
    "v1.0.0-alpha.1",
    "v1.0.0-rc.0",
    "v1.0.0-beta.30000",
    "v1.65536.3",
  ])("rejects %s", (v) => expect(() => version(v)).toThrow());
});
