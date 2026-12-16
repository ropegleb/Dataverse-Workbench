import { describe, expect, it } from "vitest";
import {
  account,
  attributes,
  contact,
  records,
  simulate,
} from "../src/fixtures";
import {
  compile,
  fresh,
  group,
  links,
  lookupJoin,
  odata,
  parse,
  pruneLookups,
  validate,
} from "../src/find/query";

const company = {
  name: "contact_customer_accounts",
  kind: "N:1",
  table: "account",
  to: "parentcustomerid",
  from: "accountid",
};
const catalog = {
  contact: { fields: attributes(contact, "en"), relations: [company] },
  account: { fields: attributes(account, "en"), relations: [] },
};

describe("Columns from lookup fields", () => {
  it("reuses the outer join and keeps contacts with no company", () => {
    const q = fresh(contact);
    const link = lookupJoin(q, company);
    q.columns.push({ source: link.alias, name: "name" });
    q.columns.push({
      source: lookupJoin(q, company).alias,
      name: "address1_city",
    });
    q.orders.push({ key: link.alias + ".name", desc: false });
    expect(links(q)).toHaveLength(1);
    const xml = compile(q);
    expect(xml).toContain(
      'name="account" from="accountid" to="parentcustomerid"',
    );
    expect(xml).toContain('link-type="outer"');
    expect(xml).not.toContain("<filter");
    const restored = parse(xml).q!;
    validate(restored, catalog);
    expect(restored.links).toHaveLength(0);
    expect(restored.lookups).toHaveLength(1);
    expect(compile(restored)).toBe(xml);
    const [a, b] = records(contact);
    const result = simulate(contact, restored, 1, 25, [
      a,
      { ...b, parentcustomerid: null },
    ]);
    expect(result.total).toBe(2);
    expect(
      result.rows.find((r) => r.contactid === a.contactid)?.[
        link.alias + ".name"
      ],
    ).toBe("Alpine Studio");
    expect(
      result.rows.find((r) => r.contactid === b.contactid)?.[
        link.alias + ".name"
      ],
    ).toBeUndefined();
    expect(() =>
      odata("https://example.test", contact, restored, catalog),
    ).toThrow();
  });
  it("keeps two lookups to one target and two targets of one customer field distinct", () => {
    const q = fresh(contact);
    const a = lookupJoin(q, company);
    const b = lookupJoin(q, { ...company, to: "backupcompanyid" });
    const c = lookupJoin(q, {
      ...company,
      table: "contact",
      from: "contactid",
    });
    expect(new Set([a.alias, b.alias, c.alias]).size).toBe(3);
    q.columns.push(
      { source: a.alias, name: "name" },
      { source: b.alias, name: "name" },
      { source: c.alias, name: "fullname" },
    );
    expect(parse(compile(q)).q?.lookups).toHaveLength(3);
  });
  it("never overwrites or prunes a manually filtered join", () => {
    const q = fresh(contact);
    const alias = lookupJoin(q, company).alias;
    pruneLookups(q);
    q.links.push({
      alias,
      name: "account",
      from: "accountid",
      to: "parentcustomerid",
      outer: true,
      filter: group(),
      links: [],
    });
    q.links[0].filter.items.push({ field: "name", op: "not-null", values: [] });
    const l = lookupJoin(q, company);
    expect(l.alias).not.toEqual(alias);
    q.columns.push({ name: "name", source: l.alias });
    const restored = parse(compile(q)).q!;
    expect(restored.links).toHaveLength(1);
    expect(restored.lookups).toHaveLength(1);
    restored.columns.pop();
    pruneLookups(restored);
    expect(restored.lookups).toBeUndefined();
    expect(restored.links[0].filter.items).toHaveLength(1);
  });
  it("shows a projection in Filters when the user adds an XML predicate", () => {
    const q = fresh(contact);
    const l = lookupJoin(q, company);
    q.columns.push({ name: "name", source: l.alias });
    q.filter.items.push({
      entity: l.alias,
      field: "name",
      op: "not-null",
      values: [],
    });
    const restored = parse(compile(q)).q!;
    expect(restored.lookups).toBeUndefined();
    expect(restored.links).toHaveLength(1);
    expect(compile(restored)).toBe(compile(q));
  });
  it("rejects collection relationships and counts lookup joins toward the link limit", () => {
    const q = fresh(contact);
    expect(() => lookupJoin(q, { ...company, kind: "1:N" })).toThrow();
    for (let i = 0; i < 16; i++) {
      const l = lookupJoin(q, { ...company, to: "company" + i });
      q.columns.push({ name: "name", source: l.alias });
    }
    expect(() => validate(q, catalog)).toThrow("15 links");
  });
});
