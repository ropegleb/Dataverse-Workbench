import { DOMParser, type Element as El } from "@xmldom/xmldom";
import {
  identifier,
  guid,
  numeric,
  lookupType,
  type Table,
  type Meta,
  type Field,
  type Relation,
} from "../types";
export type Condition = {
  field: string;
  op: string;
  values: string[];
  entity?: string;
};
export type Group = { logic: "and" | "or"; items: (Group | Condition)[] };
export type Source = { name: string; filter: Group; links: Link[] };
export type Link = Source & {
  alias: string;
  from: string;
  to: string;
  outer: boolean;
  via?: Relation["via"];
};
export type Column = {
  name: string;
  source?: string;
  alias?: string;
  fn?: string;
  date?: string;
};
export type Sort = { key: string; desc: boolean };
export type Query = Source & {
  columns: Column[];
  orders: Sort[];
  distinct: boolean;
  aggregate: boolean;
};
export type Catalog = Record<string, Meta>;
export const group = (): Group => ({ logic: "and", items: [] });
export const fresh = (t: Table): Query => ({
  name: t.name,
  columns: [{ name: t.primary }],
  filter: group(),
  links: [],
  orders: [],
  distinct: false,
  aggregate: false,
});
export const key = (c: Column) =>
  c.alias || (c.source ? c.source + "." : "") + c.name;
export const links = (s: Source): Link[] =>
  s.links.flatMap((l) => [l, ...links(l)]);
export function resolve(
  q: Query,
  meta: Catalog,
  name: string,
  source?: string,
) {
  const table = source
    ? links(q).find((l) => l.alias === source)?.name
    : q.name;
  return table ? meta[table]?.fields.find((f) => f.name === name) : undefined;
}
export const none = [
  "null",
  "not-null",
  "eq-userid",
  "ne-userid",
  "today",
  "yesterday",
  "tomorrow",
  "this-month",
  "last-month",
  "this-year",
];
export const multi = [
  "in",
  "not-in",
  "between",
  "not-between",
  "contain-values",
  "not-contain-values",
];
export const relative = ["last-x-days", "next-x-days", "olderthan-x-months"];
export function ops(t: string) {
  let list = ["eq", "ne"];
  if (t === "DateTime")
    list = [
      "eq",
      "ne",
      "on",
      "on-or-before",
      "on-or-after",
      "gt",
      "lt",
      "ge",
      "le",
      "between",
      ...relative,
      ...none.slice(4),
    ];
  else if (numeric(t))
    list.push("gt", "lt", "ge", "le", "between", "not-between", "in", "not-in");
  else if (t === "MultiSelectPicklist")
    list = ["contain-values", "not-contain-values"];
  else if (lookupType(t)) list.push("eq-userid", "ne-userid", "in", "not-in");
  else if (["String", "Memo", "EntityName"].includes(t))
    list.push("like", "not-like", "begins-with", "ends-with", "in", "not-in");
  else if (t !== "Boolean") list.push("in", "not-in");
  return [...list, "null", "not-null"];
}
export const aggregates = (t: string) => [
  "group",
  "count",
  "countcolumn",
  "distinctcount",
  ...(numeric(t)
    ? ["sum", "avg", "min", "max"]
    : t === "DateTime"
      ? ["min", "max"]
      : []),
];
export const esc = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("'", "&apos;")
    .replaceAll("\n", "&#10;")
    .replaceAll("\r", "&#13;")
    .replaceAll("\t", "&#9;");
function attr(k: string, v?: string) {
  return v ? " " + k + '="' + esc(v) + '"' : "";
}
export function validate(q: Query, meta: Catalog) {
  const names = links(q).map((l) => l.alias);
  if (links(q).reduce((sum, l) => sum + (l.via ? 2 : 1), 0) > 15)
    throw Error("15 links");
  if (
    names.length > 15 ||
    names.some((a) => !identifier.test(a)) ||
    new Set(names).size !== names.length
  )
    throw Error("Alias");
  if (
    !q.columns.length ||
    new Set(q.columns.map(key)).size !== q.columns.length
  )
    throw Error("Columns");
  for (const c of q.columns) {
    const f = resolve(q, meta, c.name, c.source);
    if (!f || (c.alias && !identifier.test(c.alias))) throw Error(key(c));
    if (
      q.aggregate &&
      (!c.alias ||
        !aggregates(f.type).includes(c.fn || "") ||
        (c.fn === "group" && f.type === "DateTime" && !c.date))
    )
      throw Error("Aggregate: " + c.name);
  }
  for (const o of q.orders)
    if (
      !q.columns.some((c) => key(c) === o.key) &&
      !(!q.aggregate && !q.distinct && resolve(q, meta, o.key))
    )
      throw Error("Order " + o.key);
  function check(g: Group, source?: string) {
    for (const item of g.items) {
      if ("items" in item) {
        check(item, source);
        continue;
      }
      const { field, entity, op, values } = item;
      const f = resolve(q, meta, field, entity || source);
      if (!f || !ops(f.type).includes(op)) throw Error(field + " / " + op);
      if (none.includes(op)) continue;
      if (
        !values.length ||
        (op.includes("between") && values.length !== 2) ||
        (!multi.includes(op) && values.length !== 1)
      )
        throw Error(field);
      for (const v of values) {
        if (!v.trim() || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v))
          throw Error(field);
        if (relative.includes(op)) {
          if (!/^[1-9]\d*$/.test(v)) throw Error(field);
          continue;
        }
        if (
          (lookupType(f.type) || f.type === "Uniqueidentifier") &&
          !guid.test(v)
        )
          throw Error(field);
        if (f.type === "Boolean" && !/^(0|1|true|false)$/.test(v))
          throw Error(field);
        if (
          [
            "Integer",
            "BigInt",
            "State",
            "Status",
            "Picklist",
            "MultiSelectPicklist",
          ].includes(f.type) &&
          !/^-?\d+$/.test(v)
        )
          throw Error(field);
        if (
          numeric(f.type) &&
          (!Number.isFinite(+v) || !/^-?\d+(\.\d+)?([Ee][+-]?\d+)?$/.test(v))
        )
          throw Error(field);
        if (
          f.type === "DateTime" &&
          (!/^\d{4}-\d\d-\d\d/.test(v) ||
            isNaN(Date.parse(v)) ||
            new Date(v.slice(0, 10)).toISOString().slice(0, 10) !==
              v.slice(0, 10))
        )
          throw Error(field);
      }
    }
  }
  check(q.filter);
  for (const l of links(q)) check(l.filter, l.alias);
}
export function compile(q: Query) {
  const lines: string[] = [];
  const line = (i: number, s: string) => lines.push("  ".repeat(i) + s);
  function filter(g: Group, i: number) {
    if (!g.items.length) return;
    line(i, '<filter type="' + g.logic + '">');
    for (const x of g.items) {
      if ("items" in x) {
        filter(x, i + 1);
        continue;
      }
      const head =
        "<condition" +
        attr("entityname", x.entity) +
        attr("attribute", x.field) +
        attr("operator", x.op);
      if (multi.includes(x.op)) {
        line(i + 1, head + ">");
        for (const v of x.values) line(i + 2, "<value>" + esc(v) + "</value>");
        line(i + 1, "</condition>");
      } else
        line(
          i + 1,
          head +
            (none.includes(x.op)
              ? ""
              : ' value="' + esc(x.values[0] ?? "") + '"') +
            " />",
        );
    }
    line(i, "</filter>");
  }
  function source(s: Source, i: number, alias?: string) {
    for (const c of q.columns.filter((c) => c.source === alias)) {
      const fn =
        c.fn === "group"
          ? ' groupby="true"' + attr("dategrouping", c.date)
          : c.fn === "distinctcount"
            ? ' aggregate="countcolumn" distinct="true"'
            : attr("aggregate", c.fn);
      line(
        i,
        "<attribute" +
          attr("name", c.name) +
          attr("alias", c.alias) +
          fn +
          " />",
      );
    }
    if (!alias)
      for (const o of q.orders) {
        const c = q.columns.find((c) => key(c) === o.key);
        line(
          i,
          "<order" +
            (c?.alias
              ? attr("alias", c.alias)
              : attr("attribute", c?.name || o.key) +
                attr("entityname", c?.source)) +
            (o.desc ? ' descending="true"' : "") +
            " />",
        );
      }
    filter(s.filter, i);
    for (const l of s.links) {
      const join = attr("link-type", l.outer ? "outer" : "inner");
      if (l.via)
        line(
          i,
          "<link-entity" +
            attr("name", l.via.table) +
            attr("from", l.via.left) +
            attr("to", l.to) +
            join +
            ' intersect="true">',
        );
      const j = l.via ? i + 1 : i;
      line(
        j,
        "<link-entity" +
          attr("name", l.name) +
          attr("from", l.from) +
          attr("to", l.via?.right || l.to) +
          attr("alias", l.alias) +
          join +
          ">",
      );
      source(l, j + 1, l.alias);
      line(j, "</link-entity>");
      if (l.via) line(i, "</link-entity>");
    }
  }
  line(
    0,
    "<fetch" +
      (q.aggregate ? ' aggregate="true"' : "") +
      (q.distinct ? ' distinct="true"' : "") +
      ">",
  );
  line(1, "<entity" + attr("name", q.name) + ">");
  source(q, 2);
  line(1, "</entity>");
  line(0, "</fetch>");
  return lines.join("\n");
}
class Unsupported extends Error {}
const unsupported = (why: string): never => {
  throw new Unsupported(why);
};
const get = (e: El, a: string) => e.getAttribute(a) || "";
function children(e: El) {
  return Array.from(e.childNodes).filter((n) => n.nodeType === 1) as El[];
}
function root(xml: string) {
  if (xml.length > 500000 || /<!|<\?(?!xml\s)/i.test(xml))
    throw Error("Unsafe XML");
  const e = new DOMParser({
    onError: (_level, message) => {
      throw Error(message);
    },
  }).parseFromString(xml, "application/xml").documentElement;
  if (
    !e ||
    e.tagName !== "fetch" ||
    children(e).length !== 1 ||
    children(e)[0].tagName !== "entity" ||
    !identifier.test(get(children(e)[0], "name"))
  )
    throw Error('Expected <fetch><entity name="…">');
  return e;
}
export function parse(xml: string): {
  name: string;
  q?: Query;
  reason?: string;
} {
  const r = root(xml),
    entity = children(r)[0],
    name = get(entity, "name");
  const bool = (e: El, k: string) => ["true", "1"].includes(get(e, k));
  const q: Query = {
    name,
    columns: [],
    orders: [],
    filter: group(),
    links: [],
    distinct: bool(r, "distinct"),
    aggregate: bool(r, "aggregate"),
  };
  function allow(e: El, keys: string) {
    for (const a of Array.from(e.attributes))
      if (!keys.split(" ").includes(a.name)) unsupported(a.name);
    for (const n of Array.from(e.childNodes))
      if (n.nodeType === 3 && n.textContent?.trim() && e.tagName !== "value")
        unsupported(e.tagName);
  }
  function readGroup(e: El): Group {
    allow(e, "type");
    if (!["", "and", "or"].includes(get(e, "type"))) unsupported("type");
    return {
      logic: get(e, "type") === "or" ? "or" : "and",
      items: children(e).map((x) => {
        if (x.tagName === "filter") return readGroup(x);
        if (x.tagName !== "condition") unsupported(x.tagName);
        allow(x, "attribute operator value entityname uiname uitype");
        const op = get(x, "operator");
        if (
          ![
            "String",
            "DateTime",
            "Integer",
            "Lookup",
            "MultiSelectPicklist",
          ].some((t) => ops(t).includes(op))
        )
          unsupported(op);
        const values = children(x).map((v) => {
          allow(v, "uiname uitype");
          if (v.tagName !== "value" || children(v).length)
            unsupported(v.tagName);
          return v.textContent || "";
        });
        if (x.hasAttribute("value")) values.push(get(x, "value"));
        if (
          (none.includes(op) && values.length) ||
          (!multi.includes(op) && values.length > 1)
        )
          unsupported(op);
        return {
          field: get(x, "attribute"),
          entity: get(x, "entityname") || undefined,
          op,
          values,
        };
      }),
    };
  }
  function read(s: Source, e: El, alias?: string) {
    let filtered = false;
    for (const x of children(e)) {
      const n = get(x, "name");
      if (x.tagName === "attribute") {
        allow(x, "name alias aggregate groupby dategrouping distinct");
        if (children(x).length) unsupported(n);
        const fn = bool(x, "groupby")
          ? "group"
          : bool(x, "distinct")
            ? "distinctcount"
            : get(x, "aggregate") || undefined;
        if (
          !!fn !== q.aggregate ||
          (bool(x, "distinct") && get(x, "aggregate") !== "countcolumn") ||
          (fn !== "group" && get(x, "dategrouping"))
        )
          unsupported(n);
        q.columns.push({
          name: n,
          source: alias,
          alias: get(x, "alias") || undefined,
          fn,
          date: get(x, "dategrouping") || undefined,
        });
      } else if (x.tagName === "order" && !alias) {
        allow(x, "attribute descending alias entityname");
        if (children(x).length || (get(x, "alias") && get(x, "attribute")))
          unsupported("order");
        q.orders.push({
          key:
            get(x, "alias") ||
            [get(x, "entityname"), get(x, "attribute")]
              .filter(Boolean)
              .join("."),
          desc: bool(x, "descending"),
        });
      } else if (x.tagName === "filter" && !filtered) {
        s.filter = readGroup(x);
        filtered = true;
      } else if (x.tagName === "link-entity") {
        allow(x, "name from to alias link-type intersect");
        const via = bool(x, "intersect");
        const node = via ? children(x)[0] : x;
        if (
          via &&
          (children(x).length !== 1 ||
            node.tagName !== "link-entity" ||
            get(node, "link-type") !== get(x, "link-type") ||
            get(x, "alias"))
        )
          unsupported("intersect");
        if (via) allow(node, "name from to alias link-type");
        const a = get(node, "alias");
        if (
          !a ||
          !["", "outer", "inner"].includes(get(node, "link-type")) ||
          !get(node, "from") ||
          !get(node, "to")
        )
          unsupported("link-entity");
        const l: Link = {
          name: get(node, "name"),
          alias: a,
          from: get(node, "from"),
          to: get(x, "to"),
          outer: get(node, "link-type") === "outer",
          links: [],
          filter: group(),
          via: via
            ? { table: n, left: get(x, "from"), right: get(node, "to") }
            : undefined,
        };
        s.links.push(l);
        read(l, node, a);
      } else unsupported(x.tagName);
    }
  }
  try {
    allow(r, "version mapping output-format distinct aggregate");
    if (get(r, "output-format") && get(r, "output-format") !== "xml-platform")
      unsupported("output-format");
    if (get(r, "mapping") && get(r, "mapping") !== "logical")
      unsupported("mapping");
    allow(entity, "name");
    read(q, entity);
    if (!q.columns.length) unsupported("all attributes");
    if (
      q.columns.some(
        (c) =>
          c.fn &&
          ![
            "group",
            "count",
            "countcolumn",
            "distinctcount",
            "sum",
            "avg",
            "min",
            "max",
          ].includes(c.fn),
      )
    )
      unsupported("aggregate");
    return { name, q };
  } catch (e) {
    if (e instanceof Unsupported) return { name, reason: e.message };
    throw e;
  }
}
export function paged(
  xml: string,
  t: Table,
  page: number,
  count: number,
  cookie?: string,
) {
  const r = root(xml);
  if (get(children(r)[0], "name") !== t.name) throw Error("Table");
  if (["top", "count", "page", "paging-cookie"].some((k) => r.hasAttribute(k)))
    return xml;
  r.setAttribute("page", String(page));
  r.setAttribute("count", String(count));
  if (cookie) r.setAttribute("paging-cookie", cookie);
  if (!["true", "1"].includes(get(r, "aggregate"))) {
    r.setAttribute("returntotalrecordcount", "true");
    const e = children(r)[0];
    if (
      !["true", "1"].includes(get(r, "distinct")) &&
      !children(e).some(
        (x) => x.tagName === "order" && get(x, "attribute") === t.key,
      )
    ) {
      const o = e.ownerDocument!.createElement("order");
      o.setAttribute("attribute", t.key);
      e.appendChild(o);
    }
  }
  return r.toString();
}
export function odata(origin: string, t: Table, q: Query, m: Catalog) {
  validate(q, m);
  if (!identifier.test(t.set) || t.name !== q.name) throw Error("Entity set");
  if (
    q.aggregate ||
    q.distinct ||
    q.links.length ||
    q.columns.some((c) => c.alias)
  )
    throw Error("aggregate / distinct / link / alias");
  const field = (name: string) => resolve(q, m, name)!;
  const prop = (name: string) =>
    lookupType(field(name).type) ? "_" + name + "_value" : name;
  function condition(c: Condition | Group): string {
    if ("items" in c && !c.items.length) throw Error("Empty filter");
    if ("items" in c)
      return "(" + c.items.map(condition).join(" " + c.logic + " ") + ")";
    const f: Field = field(c.field),
      p = prop(c.field);
    if (["null", "not-null"].includes(c.op))
      return p + (c.op === "null" ? " eq null" : " ne null");
    if (
      !["eq", "ne", "gt", "lt", "ge", "le"].includes(c.op) ||
      f.type === "DateTime" ||
      c.entity
    )
      throw Error(c.field + " / " + c.op);
    if (
      !numeric(f.type) &&
      !lookupType(f.type) &&
      ![
        "Boolean",
        "String",
        "Memo",
        "Uniqueidentifier",
        "State",
        "Status",
        "Picklist",
      ].includes(f.type)
    )
      throw Error(f.type);
    const v = c.values[0];
    const literal =
      f.type === "Boolean"
        ? String(v === "1" || v === "true")
        : numeric(f.type) ||
            lookupType(f.type) ||
            ["State", "Status", "Picklist", "Uniqueidentifier"].includes(f.type)
          ? v
          : "'" + v.replaceAll("'", "''") + "'";
    if (c.op === "ne") throw Error("ne / null semantics");
    return p + " " + c.op + " " + literal;
  }
  const parts = [
    "$select=" +
      [...new Set([...q.columns.map((c) => prop(c.name)), t.key])].join(","),
  ];
  if (q.filter.items.length)
    parts.push(
      "$filter=" +
        encodeURIComponent(condition(q.filter)).replaceAll("'", "%27"),
    );
  if (q.orders.length)
    parts.push(
      "$orderby=" +
        q.orders
          .map((o) => {
            if (lookupType(field(o.key).type) || field(o.key).options?.length)
              throw Error(o.key);
            return prop(o.key) + (o.desc ? "%20desc" : "%20asc");
          })
          .join(","),
    );
  return origin + "/api/data/v9.2/" + t.set + "?" + parts.join("&");
}
