import { describe, expect, it } from "vitest";
import {
  attributes,
  contact,
  phonecall,
  records,
  simulate,
} from "../src/fixtures";
import {
  compile,
  fresh,
  group,
  linkUsage,
  parse,
  projectedLinks,
  requiredJoins,
  validate,
  type Query,
} from "../src/find/query";

function withCalls(): Query {
  return {
    ...fresh(contact),
    links: [
      {
        name: "phonecall",
        alias: "calls",
        from: "regardingobjectid",
        to: "contactid",
        outer: false,
        exists: true,
        links: [],
        filter: group(),
      },
    ],
  };
}

const meta = {
  contact: { fields: attributes(contact, "en"), relations: [] },
  phonecall: { fields: attributes(phonecall, "en"), relations: [] },
};

describe("Relationship modes", () => {
  it("keeps the exclusion outside an OR group and filters matching calls before exclusion", () => {
    const q = withCalls();
    const l = q.links[0];
    l.exists = false;
    l.exclude = true;
    q.filter = {
      logic: "or",
      items: [
        { field: "emailaddress1", op: "eq", values: ["contact0@example.com"] },
        { field: "emailaddress1", op: "eq", values: ["contact1@example.com"] },
      ],
    };
    l.filter.items.push({
      field: "subject",
      op: "eq",
      values: ["Follow-up 2"],
    });
    const xml = compile(q);
    expect(xml).toMatch(/<filter type="and">\s*<filter type="or">/);
    expect(xml).toMatch(/<\/filter>\s*<link-entity [^>]+link-type="not any">/);
    const parsed = parse(xml).q!;
    validate(parsed, meta);
    expect(compile(parsed)).toEqual(xml);
    expect(simulate(contact, parsed, 1, 10).rows).toEqual([
      records(contact)[1],
    ]);
    expect(projectedLinks(parsed)).toHaveLength(0);
  });

  it("keeps unsupported OR exclusions XML-only", () => {
    const q = withCalls();
    Object.assign(q.links[0], { exclude: true, exists: false });
    const input = compile(q).replace('type="and"', 'type="or"');
    expect(parse(input).q).toBeUndefined();
  });

  it("rejects projecting a field from an excluded relationship", () => {
    const q = withCalls();
    Object.assign(q.links[0], { exclude: true, exists: false });
    q.columns.push({ source: "calls", name: "subject" });
    expect(() => validate(q, meta)).toThrow("NOT ANY");
    expect(parse(compile(q)).q).toBeUndefined();
  });

  it("preserves multiple exclusions and an intersect target", () => {
    const q = withCalls();
    const l = q.links[0];
    l.exists = false;
    l.exclude = true;
    q.links.push({
      ...l,
      alias: "other",
      from: "activityid",
      via: { table: "sample_intersect", left: "leftid", right: "rightid" },
    });
    const xml = compile(q);
    expect(xml.match(/link-type="not any"/g)).toHaveLength(2);
    expect(xml).toContain('to="rightid" alias="other" link-type="inner"');
    expect(compile(parse(xml).q!)).toEqual(xml);
  });

  it("only promotes the path of a selected nested field and preserves sibling links", () => {
    const q = withCalls();
    const parent = q.links[0];
    const child = { ...parent, alias: "child", links: [] };
    parent.links.push(child, { ...child, alias: "other" });
    expect(requiredJoins(q).size).toBe(0);
    q.columns.push({ source: "child", name: "subject" });
    expect([...requiredJoins(q)].map((l) => l.alias)).toEqual([
      "calls",
      "child",
    ]);
    for (const l of requiredJoins(q)) l.exists = false;
    expect(projectedLinks(q).map((l) => l.alias)).toEqual(["calls", "child"]);
    expect(parent.links[1].exists).toBe(true);
  });
  it.each([
    ["exists", 2],
    ["inner", 6],
    ["outer", 7],
  ] as const)(
    "maps three contacts with four, two and zero calls to %s",
    (mode, total) => {
      const query = withCalls();
      query.links[0].exists = mode === "exists";
      query.links[0].outer = mode === "outer";
      const xml = compile(query);
      expect(xml).toContain('link-type="' + mode + '"');
      expect(xml).not.toContain("distinct");
      const parsed = parse(xml).q!;
      validate(parsed, meta);
      expect(compile(parsed)).toBe(xml);
      const result = simulate(
        contact,
        parsed,
        1,
        10,
        records(contact).slice(0, 3),
      );
      expect(result.total).toBe(total);
      expect(new Set(result.rows.map((row) => row.contactid)).size).toBe(
        mode === "outer" ? 3 : 2,
      );
    },
  );

  it("retains predicates inside the existence test without projecting calls", () => {
    const q = withCalls();
    q.links[0].filter.items.push({
      field: "subject",
      op: "eq",
      values: ["Follow-up 2"],
    });
    const parsed = parse(compile(q)).q!;
    validate(parsed, meta);
    expect(simulate(contact, parsed, 1, 10).rows).toEqual([
      records(contact)[0],
    ]);
    expect(projectedLinks(parsed)).toEqual([]);
  });

  it("tests the intersect table for existence while matching its target", () => {
    const q = withCalls();
    q.links[0].via = {
      table: "sample_intersect",
      left: "leftid",
      right: "rightid",
    };
    q.links[0].from = "activityid";
    const xml = compile(q);
    expect(xml).toContain('link-type="exists" intersect="true"');
    expect(xml).toContain('to="rightid" alias="calls" link-type="inner"');
    expect(compile(parse(xml).q!)).toBe(xml);
  });

  it.each(["columns", "orders", "filters"] as const)(
    "protects %s on a descendant when switching mode",
    (use) => {
      const q = withCalls();
      const link = q.links[0];
      link.links.push({ ...link, alias: "child", links: [], exists: false });
      if (use === "columns")
        q.columns.push({ name: "subject", source: "child" });
      if (use === "orders")
        q.orders.push({ key: "child.subject", desc: false });
      if (use === "filters")
        q.filter.items.push({
          logic: "or",
          items: [
            {
              field: "subject",
              op: "not-null",
              entity: "child",
              values: [],
            },
          ],
        });
      expect(linkUsage(q, link)[use]).toBe(true);
      expect(projectedLinks(q)).toHaveLength(0);
      expect(() => validate(q, meta)).toThrow("EXISTS");
      expect(parse(compile(q)).q).toBeUndefined();
      link.exists = false;
      expect(projectedLinks(q)).toHaveLength(2);
    },
  );
});
