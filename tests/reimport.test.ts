import { isolated } from "../src/bridge";
import { afterEach } from "vitest";
import { describe, expect, it, vi } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { contact, demo, id } from "../src/fixtures";
import {
  compile,
  fresh,
  group,
  lookupJoin,
  type Link,
} from "../src/find/query";
import { excelPlan, excelQuery, prepareExcel } from "../src/find/reimport";
import { checkWorkbook } from "../src/find/checkWorkbook";
import { serialize } from "../src/find/export";

const table = { ...contact, objectType: 2 };
const lookup = {
  name: "company",
  table: "account",
  from: "accountid",
  to: "parentcustomerid",
  kind: "N:1",
};
const meta = {
  contact: {
    fields: [
      { name: "emailaddress1", label: "Email", type: "String", editable: true },
      { name: "fullname", label: "Full name", type: "String", editable: false },
      {
        name: "parentcustomerid",
        label: "Company",
        type: "Customer",
        editable: true,
      },
      { name: "file", label: "File", type: "File", editable: true },
    ],
    relations: [lookup],
  },
};
const calls: Link = {
  name: "phonecall",
  alias: "calls",
  from: "regardingobjectid",
  to: "contactid",
  outer: false,
  filter: group(),
  links: [],
};
function query() {
  const q = fresh(table);
  q.columns.push({ name: "emailaddress1", alias: "email" });
  return q;
}
describe("Dynamics projection", () => {
  it("keeps root fields and lookup fields once and labels their editability", () => {
    const q = query();
    const l = lookupJoin(q, lookup);
    q.columns.push(
      { name: "emailaddress1" },
      { name: "parentcustomerid" },
      { name: "name", source: l.alias },
      { name: "file" },
      { name: "contactid" },
    );
    q.orders.push(
      { key: "email", desc: true },
      { key: l.alias + ".name", desc: false },
    );
    const plan = excelPlan(table, q, meta, false);
    expect(plan.reason).toBe("");
    expect(plan.fields).toEqual([
      "fullname",
      "emailaddress1",
      "parentcustomerid",
      l.alias + ".name",
      "file",
      "contactid",
    ]);
    expect(plan.preview.map((c) => c.editable)).toEqual([
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
    const xml = compile(excelQuery(table, q, plan.fields));
    expect(xml).toContain('<order attribute="emailaddress1" descending="true"');
    expect(xml).toContain('<attribute name="fullname"');
    expect(xml).toContain('<attribute name="name"');
    expect(xml).toContain('<link-entity name="account"');
    expect(xml.match(/<attribute name="contactid"/g)).toHaveLength(1);
    expect(xml).not.toContain('alias="email"');
    expect(compile(q)).toContain("link-entity");
  });
  it.each([true, false])(
    "blocks a multiplying detail join, outer=%s",
    (outer) => {
      expect(
        excelPlan(
          table,
          { ...query(), links: [{ ...calls, outer }] },
          meta,
          false,
        ).reason,
      ).toBe("EXCEL_JOIN");
    },
  );
  it("keeps filter-only links and primary filters in the full export", () => {
    const q = query();
    q.links = [
      { ...calls, exists: true },
      { ...calls, alias: "other", exclude: true },
    ];
    q.filter.items.push({ field: "fullname", op: "not-null", values: [] });
    expect(excelPlan(table, q, meta, false).reason).toBe("");
    const xml = compile(excelQuery(table, q, ["emailaddress1"]));
    expect(xml).toContain('link-type="exists"');
    expect(xml).toContain('link-type="not any"');
    expect(xml).toContain('attribute="fullname"');
  });
  it("keeps lookup filters but blocks nested detail joins", () => {
    const q = query();
    const l = {
      ...calls,
      name: "account",
      from: "accountid",
      to: "parentcustomerid",
      outer: true,
    };
    q.links = [l];
    expect(excelPlan(table, q, meta, false).reason).toBe("");
    expect(excelQuery(table, q, []).links).toEqual([l]);
    l.links = [calls];
    expect(excelPlan(table, q, meta, false).reason).toBe("EXCEL_JOIN");
  });
  it("requires known record identity and current results even for reference fields", () => {
    expect(excelPlan(table, undefined, meta, false).reason).toBe("EXCEL_QUERY");
    expect(excelPlan(table, query(), meta, true).reason).toBe("EXCEL_STALE");
    expect(excelPlan(table, fresh(table), meta, false).reason).toBe("");
    expect(
      excelPlan(table, { ...fresh(table), columns: [] }, meta, false).reason,
    ).toBe("EXCEL_FIELDS");
    expect(
      excelPlan(table, { ...query(), aggregate: true }, meta, false).reason,
    ).toBe("EXCEL_SUMMARY");
    expect(
      excelPlan(table, { ...query(), distinct: true }, meta, false).reason,
    ).toBe("EXCEL_DISTINCT");
    expect(
      excelPlan({ ...table, external: true }, query(), meta, false).reason,
    ).toBe("EXCEL_TABLE");
  });
  it("preserves aliased lookup fields and OR groups within selected IDs", () => {
    const q = query();
    const link = lookupJoin(q, lookup);
    q.filter = {
      logic: "or",
      items: [
        { field: "fullname", op: "not-null", values: [] },
        { field: "emailaddress1", op: "not-null", values: [] },
      ],
    };
    q.columns.push({ name: "name", source: link.alias, alias: "companyname" });
    const plan = excelPlan(table, q, meta, false);
    const selected = excelQuery(table, q, plan.fields, [id(1)]);
    expect(selected.filter.logic).toBe("and");
    expect(selected.filter.items[0]).toEqual(q.filter);
    expect(selected.lookups).toEqual([link]);
    expect(selected.columns).toContainEqual({
      name: "name",
      source: link.alias,
    });
    expect(compile(selected)).toContain('link-type="outer"');
    expect(compile(selected)).not.toContain("companyname");
    expect(compile(selected)).toContain(id(1));
    expect(excelQuery(table, q, []).lookups).toEqual([]);
  });
  it("checks the cardinality of restored lookup projections", () => {
    const q = query();
    q.lookups = [{ ...calls, outer: true }];
    expect(excelPlan(table, q, meta, false).reason).toBe("EXCEL_JOIN");
  });
  it("validates all pages before requesting a server workbook", async () => {
    const client = await demo();
    const read = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [{ contactid: id(1) }],
        cookie: "abc",
        more: true,
      })
      .mockResolvedValueOnce({ rows: [{ contactid: id(2) }], more: false });
    const exportExcel = vi.fn().mockResolvedValue("server");
    const out = await prepareExcel(
      { ...client, read, exportExcel },
      table,
      query(),
      ["emailaddress1"],
      undefined,
      new AbortController().signal,
      vi.fn(),
    );
    expect(read.mock.calls[1][1]).toContain('paging-cookie="abc"');
    expect(read.mock.calls[0][1]).not.toContain("emailaddress1");
    expect(out.expected).toEqual([id(1), id(2)]);
    expect(exportExcel.mock.calls[0][1]).not.toMatch(
      /paging-cookie|page=|count=/,
    );
  });
  it("rejects duplicate IDs, missing keys and cancellations before download", async () => {
    const exportExcel = vi.fn();
    const client = { ...(await demo()), exportExcel };
    const start = (
      rows: Record<string, string>[],
      signal = new AbortController().signal,
    ) =>
      prepareExcel(
        client,
        table,
        query(),
        ["emailaddress1"],
        rows,
        signal,
        vi.fn(),
      );
    const row = { contactid: id(1) };
    await expect(start([row, row])).rejects.toThrow("EXCEL_DUPLICATE");
    await expect(start([{}])).rejects.toThrow("EXCEL_ID");
    await expect(start([row], AbortSignal.abort())).rejects.toThrow();
    expect(exportExcel).not.toHaveBeenCalled();
  });
});

function makeBook(ids: string[], transform = (s: string) => s) {
  const zip = unzipSync(
    serialize(
      ids.map((id) => ({
        Record: id,
        Checksum: "signature",
        Modified: 46200,
        Email: "test@example.com",
      })),
      "xlsx",
    ),
  );
  const path = "xl/worksheets/sheet1.xml";
  zip[path] = strToU8(
    transform(
      strFromU8(zip[path]).replace(
        "<sheetData>",
        '<cols><col min="1" max="3" hidden="1"/></cols><sheetData>',
      ),
    ),
  );
  return zip;
}
const readBook = (zip: Record<string, Uint8Array>, expected = [id(1)]) =>
  checkWorkbook({
    file: Buffer.from(zipSync(zip)).toString("base64"),
    expected,
  }).bytes;
describe("Native workbook validation", () => {
  it("preserves the original file including hidden metadata and shared strings", () => {
    const zip = makeBook([id(1)], (s) =>
      s.replace(/<c r="A2".*?<\/c>/, '<c r="A2" t="s"><v>0</v></c>'),
    );
    zip["xl/sharedStrings.xml"] = strToU8(
      "<sst><si><t>{" + id(1) + "}</t></si></sst>",
    );
    zip["xl/other.xml"] = strToU8("<metadata/>");
    const bytes = zipSync(zip);
    expect(
      checkWorkbook({
        file: Buffer.from(bytes).toString("base64"),
        expected: [id(1)],
      }).bytes,
    ).toEqual(bytes);
  });
  it("rejects missing, unexpected and repeated record IDs", () => {
    for (const ids of [[id(1)], [id(1), id(3)], [id(1), id(1)]]) {
      expect(() => readBook(makeBook(ids), [id(1), id(2)])).toThrow(
        "EXCEL_CHANGED",
      );
    }
  });
  it("rejects missing hidden columns and incomplete service cells", () => {
    for (const value of ['hidden="1"', "signature", "46200"]) {
      expect(() =>
        readBook(makeBook([id(1)], (s) => s.replace(value, ""))),
      ).toThrow(value.includes("hidden") ? "EXCEL_HIDDEN" : "EXCEL_SERVICE");
    }
  });
  it("accepts implicit Open XML row and cell positions and a custom worksheet path", () => {
    const zip = makeBook([id(1), id(2)], (s) => s.replace(/ r="[^"]+"/g, ""));
    zip["xl/worksheets/records.xml"] = zip["xl/worksheets/sheet1.xml"];
    delete zip["xl/worksheets/sheet1.xml"];
    zip["xl/workbook.xml"] = strToU8(
      strFromU8(zip["xl/workbook.xml"])
        .replaceAll("r:", "rel:")
        .replace("xmlns:r=", "xmlns:rel="),
    );
    const rel = "xl/_rels/workbook.xml.rels";
    zip[rel] = strToU8(
      strFromU8(zip[rel]).replace(
        "worksheets/sheet1.xml",
        "/xl/worksheets/records.xml",
      ),
    );
    expect(readBook(zip, [id(1), id(2)])).toBeInstanceOf(Uint8Array);
  });
  it("handles explicit sparse cells, zero width and a single data sheet among visible sheets", () => {
    const zip = makeBook([id(1)], (s) =>
      s.replace('hidden="1"', 'width="0"').replace(/<c r="D2".*?<\/c>/, ""),
    );
    zip["xl/workbook.xml"] = strToU8(
      strFromU8(zip["xl/workbook.xml"]).replace(
        "<sheets>",
        '<sheets><sheet name="Info" sheetId="2" r:id="rId2"/>',
      ),
    );
    const rel = "xl/_rels/workbook.xml.rels";
    zip[rel] = strToU8(
      strFromU8(zip[rel]).replace(
        "</Relationships>",
        '<Relationship Id="rId2" Type="test/worksheet" Target="worksheets/sheet2.xml"/></Relationships>',
      ),
    );
    zip["xl/worksheets/sheet2.xml"] = strToU8(
      "<worksheet><sheetData/></worksheet>",
    );
    expect(readBook(zip)).toBeInstanceOf(Uint8Array);
  });
  it("does not count hidden helper columns or sparse gaps as visible fields", () => {
    const book = makeBook([id(1)], (s) =>
      s
        .replace(
          "</cols>",
          '<col min="4" max="5" hidden="true"/><col min="9" max="12" width="0"/></cols>',
        )
        .replaceAll('r="D', 'r="G')
        .replaceAll(
          "</row>",
          '<c t="inlineStr"><is><t>   </t></is></c><c t="inlineStr"><is><t>internal</t></is></c></row>',
        ),
    );
    const bytes = zipSync(book);
    const result = checkWorkbook({
      file: Buffer.from(bytes).toString("base64"),
      expected: [id(1)],
    });
    expect(result.headers).toEqual(["Email"]);
    expect(result.bytes).toEqual(bytes);
  });
  it("returns actual visible headers for review after validating the complete ID set", () => {
    const book = makeBook([id(1)], (s) =>
      s.replace(
        "</row>",
        '<c r="F1" t="inlineStr"><is><t>Full Name</t></is></c></row>',
      ),
    );
    const file = Buffer.from(zipSync(book)).toString("base64");
    expect(checkWorkbook({ file, expected: [id(1)] }).headers).toEqual([
      "Email",
      "Full Name",
    ]);
    expect(() => checkWorkbook({ file, expected: [id(2)] })).toThrow(
      "EXCEL_CHANGED",
    );
    expect(() => checkWorkbook({ file, expected: [id(1), id(2)] })).toThrow(
      "EXCEL_CHANGED",
    );
  });
  it("requires a visible header in addition to the three service fields", () => {
    const book = makeBook([id(1)], (s) => s.replace('max="3"', 'max="4"'));
    expect(() => readBook(book)).toThrow("EXCEL_COLUMNS");
  });
  it("still rejects a formula outside the requested range", () => {
    const book = makeBook([id(1)], (s) =>
      s.replace("</row>", '<c r="M1"><f>1+1</f></c></row>'),
    );
    expect(() => readBook(book)).toThrow("EXCEL_FORMULA");
  });
  it("rejects ordinary workbooks and invalid responses", () => {
    expect(() =>
      readBook(unzipSync(serialize([{ name: "a" }], "xlsx"))),
    ).toThrow("EXCEL_HIDDEN");
    expect(() => checkWorkbook({ file: "!", expected: [] })).toThrow(
      "EXCEL_FILE",
    );
  });
});

describe("Isolated Excel operation", () => {
  afterEach(() => vi.unstubAllGlobals());
  const env = {
    origin: "https://sample.crm.dynamics.com",
    org: id(9),
    user: id(5),
    tab: 1,
  };
  const request = {
    op: "excel" as const,
    table,
    fields: ["emailaddress1"],
    xml: compile(query()),
  };
  function setup() {
    const root = {};
    vi.stubGlobal("window", Object.assign(root, { top: root }));
    vi.stubGlobal("location", { origin: env.origin, pathname: "/main.aspx" });
  }
  it("rejects a workbook when the signed-in user changes", async () => {
    setup();
    let sent = false;
    vi.stubGlobal("fetch", async (url: string, options: RequestInit) => {
      if (url.endsWith("WhoAmI"))
        return Response.json({
          UserId: sent ? id(6) : env.user,
          OrganizationId: env.org,
        });
      if (url.includes("/savedqueries?")) return Response.json({ value: [] });
      if (url.includes("/userqueries?"))
        return Response.json({ value: [{ userqueryid: id(2) }] });
      expect(url).toBe(env.origin + "/api/data/v9.2/ExportToExcel");
      expect(options.method).toBe("POST");
      expect(JSON.parse(String(options.body)).View.userqueryid).toBe(id(2));
      sent = true;
      return Response.json({ ExcelFile: "data" });
    });
    expect(await isolated(env, request, "1")).toEqual({
      error: "DISCONNECTED",
    });
    expect(sent).toBe(true);
  });
  it("binds related layout cells to their exact link alias and validates both identifiers", async () => {
    setup();
    const fetch = vi.fn(async (url: string, options: RequestInit) => {
      if (url.endsWith("WhoAmI"))
        return Response.json({ UserId: env.user, OrganizationId: env.org });
      if (url.includes("/savedqueries?"))
        return Response.json({ value: [{ savedqueryid: id(1) }] });
      expect(JSON.parse(String(options.body)).LayoutXml).toContain(
        '<cell name="company.name" width="180" disableSorting="1"',
      );
      return Response.json({ value: { ExcelFile: "test" } });
    });
    vi.stubGlobal("fetch", fetch);
    expect(
      (await isolated(env, { ...request, fields: ["company.name"] }, "a")).data,
    ).toBe("test");
    for (const field of [
      "company.name.more",
      'company."name',
      ".name",
      "company.",
    ]) {
      expect(
        (await isolated(env, { ...request, fields: [field] }, "b")).error,
      ).toBe("Invalid name");
    }
  });
  it("requires a real view and validates field names before requesting a file", async () => {
    setup();
    const fetch = vi.fn(async (url: string) =>
      Response.json(
        url.endsWith("WhoAmI")
          ? { UserId: env.user, OrganizationId: env.org }
          : { value: [] },
      ),
    );
    vi.stubGlobal("fetch", fetch);
    expect((await isolated(env, request, "1")).error).toBe("EXCEL_VIEW");
    expect(
      (await isolated(env, { ...request, fields: ['bad"'] }, "2")).error,
    ).toBe("Invalid name");
    expect(
      fetch.mock.calls.every(([url]) => !url.endsWith("ExportToExcel")),
    ).toBe(true);
  });
});
