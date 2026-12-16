import { describe, it, expect } from "vitest";
import { account, id } from "../src/fixtures";
import {
  compile,
  parse,
  fresh,
  paged,
  withoutViewIds,
  type Query,
  type Catalog,
} from "../src/find/query";
import {
  none,
  ops,
  relative,
  multi,
  fiscalPairs,
  queryFunctions,
  operatorLabels,
} from "../src/find/operators";
import { odata, explain, ConversionIssue } from "../src/find/odata";

const fields = [
  ["name", "String"],
  ["lastusedincampaign", "DateTime"],
  ["ownerid", "Owner"],
  ["accountid", "Uniqueidentifier"],
  ["score", "Integer"],
  ["codes", "MultiSelectPicklist"],
  ["statuscode", "Status"],
  ["flag", "Boolean"],
  ["revenue", "Money"],
].map(([name, type]) => ({
  name,
  type,
  label: name,
  behavior: type === "DateTime" ? "UserLocal" : undefined,
}));
const meta: Catalog = { account: { fields, relations: [] } };
function make(field: string, op: string, values: string[] = []): Query {
  const q = fresh(account);
  q.filter.items.push({ field, op, values });
  return q;
}
function filter(q: Query) {
  const imported = parse(compile(q)).q!;
  expect(imported).toBeDefined();
  const u = new URL(odata("https://demo.example", account, imported, meta));
  return u.searchParams.get("$filter");
}
const allOps = Array.from(new Set(fields.flatMap((f) => ops(f.type))));
describe("Dataverse operator coverage", () => {
  it.each(allOps)("round trips and translates %s", (op) => {
    const f = fields.find((f) => ops(f.type).includes(op))!;
    const v = relative.includes(op)
      ? "3"
      : f.type === "DateTime"
        ? "2026-02-01"
        : f.type === "String"
          ? "Example"
          : f.type === "Owner"
            ? id(1)
            : "1";
    const values = none.includes(op)
      ? []
      : multi.includes(op)
        ? [v, fiscalPairs.includes(op) ? "2026" : v]
        : [v];
    const output = filter(make(f.name, op, values));
    expect(output).toContain(f.name);
    expect(output).not.toContain("undefined");
    if (queryFunctions[op])
      expect(output).toContain(
        "Microsoft.Dynamics.CRM." + queryFunctions[op][0] + "(",
      );
    expect(operatorLabels(op)[1]).not.toEqual(op);
  });
  it("uses the exact olderthan-x-months signature", () => {
    expect(
      filter(make("lastusedincampaign", "olderthan-x-months", ["6"])),
    ).toBe(
      "(Microsoft.Dynamics.CRM.OlderThanXMonths(PropertyName='lastusedincampaign',PropertyValue=6))",
    );
  });
  it("uses numeric fiscal parameters and quoted calendar dates", () => {
    expect(
      filter(
        make("lastusedincampaign", "in-fiscal-period-and-year", ["2", "2025"]),
      ),
    ).toContain(
      "InFiscalPeriodAndYear(PropertyName='lastusedincampaign',PropertyValue1=2,PropertyValue2=2025)",
    );
    expect(
      filter(make("lastusedincampaign", "on-or-before", ["2026-05-01"])),
    ).toContain(
      "OnOrBefore(PropertyName='lastusedincampaign',PropertyValue='2026-05-01')",
    );
  });
  it("preserves offsets and rejects ambiguous local times", () => {
    expect(
      filter(make("lastusedincampaign", "ge", ["2026-01-01T14:00:00+03:00"])),
    ).toContain("ge 2026-01-01T14:00:00+03:00");
    expect(() =>
      filter(make("lastusedincampaign", "ge", ["2026-01-01T14:00:00"])),
    ).toThrow("date");
  });
  it("escapes text, numeric codes, brackets, and OData delimiters in lists", () => {
    const values = ["O'Neil", 'x"+&?#', "a,b"];
    expect(filter(make("name", "in", values))).toContain(
      "PropertyValues=" + JSON.stringify(values),
    );
    expect(filter(make("codes", "contain-values", ["0", "2"]))).toContain(
      'ContainValues(PropertyName=\'codes\',PropertyValues=["0","2"])',
    );
    expect(filter(make("score", "between", ["-4", "0"]))).toContain(
      'PropertyValues=["-4","0"]',
    );
  });
  it("handles lookup, false and zero correctly", () => {
    expect(filter(make("ownerid", "eq", [id(2)]))).toBe(
      "(_ownerid_value eq " + id(2) + ")",
    );
    expect(filter(make("ownerid", "eq-userid"))).toBe(
      "(Microsoft.Dynamics.CRM.EqualUserId(PropertyName='ownerid'))",
    );
    expect(filter(make("flag", "eq", ["0"]))).toBe("(flag eq false)");
    expect(filter(make("statuscode", "ne", ["0"]))).toContain(
      "statuscode ne null and statuscode ne 0",
    );
  });
  it("keeps nested logic and refuses lossy patterns", () => {
    const q = make("name", "like", ["%O'Neil%"]);
    q.filter.items.push({
      logic: "or",
      items: [
        ...make("score", "gt", ["3"]).filter.items,
        ...make("score", "null").filter.items,
      ],
    });
    expect(filter(q)).toBe(
      "(contains(name,'O''Neil') and (score gt 3 or score eq null))",
    );
    expect(() => filter(make("name", "like", ["foo%bar"]))).toThrow("pattern");
  });
  it("explains a non-equivalent sort and never omits it", () => {
    const q = make("name", "not-null");
    q.orders.push({ key: "statuscode", desc: true });
    expect(() => filter(q)).toThrow("sort");
    expect(
      explain(new ConversionIssue("sort", "Status"), "ru").message,
    ).toMatch(/сортировк/);
  });
  it("strips only view identifiers, even with explicit paging or unsupported clauses", () => {
    const body = `<entity name="account"><all-attributes/><filter><condition attribute="name" operator="eq" value=" savedqueryid='literal'"/></filter></entity>`;
    const original =
      "<?xml version='1.0'?><fetch userqueryid = 'xyz' top='5' savedqueryid=\"abc\">" +
      body +
      "</fetch>";
    const safe = "<?xml version='1.0'?><fetch top='5'>" + body + "</fetch>";
    expect(withoutViewIds(original)).toBe(safe);
    expect(paged(original, account, 1, 10)).toBe(safe);
    expect(parse(original).reason).toBe("top");
    expect(parse(original.replace(" top='5'", "")).reason).toBe(
      "all-attributes",
    );
  });
});
