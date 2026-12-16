import { none, multi, relative, ops, fiscalPairs } from "./operators";
export { none, multi, relative, ops } from "./operators";
export { odata } from "./odata";
import { DOMParser, type Element as El } from "@xmldom/xmldom";
import {
  identifier,
  guid,
  numeric,
  lookupType,
  type Table,
  type Meta,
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
  exists?: boolean;
  exclude?: boolean;
  visible?: string;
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
// Dataverse includes these attributes on saved views. They describe the
// originating view, independently of the filters and projected fields.
const viewAttributes = ["version", "output-format", "mapping"] as const;
export type Query = Source & {
  // Projection-only lookup joins stay independent of the filter editor.
  lookups?: Link[];
  viewAttributes?: Partial<Record<(typeof viewAttributes)[number], string>>;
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
export const links = (s: Source & { lookups?: Link[] }): Link[] => [
  ...s.links.flatMap((l) => [l, ...links(l)]),
  ...(s.lookups ?? []),
];

const lookupAlias = (to: string, name: string) =>
  "wb_lookup_" + to + "_" + name;

export function lookupJoin(q: Query, r: Relation) {
  if (r.kind !== "N:1" || !r.from || !r.to || r.via)
    throw Error("Invalid lookup");
  const existing = q.lookups?.find(
    (l) => l.to === r.to && l.name === r.table && l.from === r.from,
  );
  if (existing) return existing;
  const base = lookupAlias(r.to, r.table);
  let alias = base;
  const used = new Set(links(q).map((l) => l.alias));
  for (let n = 2; used.has(alias); n++) alias = base + "_" + n;
  const link: Link = {
    alias,
    name: r.table,
    to: r.to,
    from: r.from,
    outer: true,
    filter: group(),
    links: [],
  };
  (q.lookups ??= []).push(link);
  return link;
}

export function pruneLookups(q: Query) {
  if (!q.lookups) return;
  q.lookups = q.lookups.filter((l) =>
    q.columns.some((c) => c.source === l.alias),
  );
  if (!q.lookups.length) delete q.lookups;
}

function restoreLookups(q: Query) {
  // Edited links with predicates or nested joins must remain visible in Filters.
  const managed = q.links.filter((l) => {
    const base = lookupAlias(l.to, l.name);
    return (
      l.outer &&
      !l.via &&
      !l.links.length &&
      !l.filter.items.length &&
      (l.alias === base ||
        (l.alias.startsWith(base + "_") &&
          /^\d+$/.test(l.alias.slice(base.length + 1)))) &&
      q.columns.some((c) => c.source === l.alias) &&
      !linkUsage(q, l).filters
    );
  });
  if (managed.length) {
    q.lookups = managed;
    q.links = q.links.filter((l) => !managed.includes(l));
  }
}
// A filter-only subtree can constrain the query but cannot expose its columns.
export const projectedLinks = (s: Source): Link[] =>
  s.links.flatMap((l) =>
    l.exists || l.exclude ? [] : [l, ...projectedLinks(l)],
  );

// A column on a nested table needs every relationship on its path to return rows.
export function linkPaths(s: Source, path: Link[] = []): Link[][] {
  return s.links.flatMap((l) => {
    const next = [...path, l];
    return [next, ...linkPaths(l, next)];
  });
}
export function requiredJoins(q: Query) {
  const sources = new Set(q.columns.map((c) => c.source));
  return new Set(
    linkPaths(q)
      .filter((path) => sources.has(path.at(-1)!.alias))
      .flat()
      .filter((l) => l.exists),
  );
}

export function linkUsage(q: Query, link: Link) {
  const aliases = new Set([link, ...links(link)].map((l) => l.alias));
  function referenced(g: Group): boolean {
    return g.items.some((item) =>
      "items" in item
        ? referenced(item)
        : !!item.entity && aliases.has(item.entity),
    );
  }
  return {
    columns: q.columns.some((c) => c.source && aliases.has(c.source)),
    orders: q.orders.some(
      (o) => o.key.includes(".") && aliases.has(o.key.split(".")[0]),
    ),
    filters: [q, ...links(q)].some((s) => referenced(s.filter)),
  };
}
function invalidExists(q: Query) {
  return links(q).some(
    (l) =>
      (l.exists || l.exclude) &&
      (l.outer ||
        (l.exists && l.exclude) ||
        Object.values(linkUsage(q, l)).some(Boolean)),
  );
}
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
  if (invalidExists(q))
    throw Error("EXISTS / NOT ANY cannot return linked columns");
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
        ((op.includes("between") || fiscalPairs.includes(op)) &&
          values.length !== 2) ||
        (!multi.includes(op) && values.length !== 1)
      )
        throw Error(field);
      for (const v of values) {
        if (!v.trim() || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v))
          throw Error(field);
        if (relative.includes(op)) {
          if (!/^[1-9]\d*$/.test(v) || !Number.isSafeInteger(+v))
            throw Error(field);
          continue;
        }
        if (
          (lookupType(f.type) || f.type === "Uniqueidentifier") &&
          !guid.test(v.replace(/^\{([^{}]+)\}$/, "$1"))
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
    // Anti-joins always restrict the parent, even when its field criteria use OR.
    const excluded = s.links.filter((l) => l.exclude);
    if (excluded.length) {
      line(i, '<filter type="and">');
      filter(s.filter, i + 1);
      for (const l of excluded) writeLink(l, i + 1);
      line(i, "</filter>");
    } else filter(s.filter, i);
    for (const l of s.links) if (!l.exclude) writeLink(l, i);
    if (s === q) for (const l of q.lookups ?? []) writeLink(l, i);
  }
  function writeLink(l: Link, i: number) {
    const join = attr(
      "link-type",
      l.exclude ? "not any" : l.exists ? "exists" : l.outer ? "outer" : "inner",
    );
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
        attr("visible", l.visible) +
        (l.via && (l.exists || l.exclude) ? attr("link-type", "inner") : join) +
        ">",
    );
    source(l, j + 1, l.alias);
    line(j, "</link-entity>");
    if (l.via) line(i, "</link-entity>");
  }
  line(
    0,
    "<fetch" +
      viewAttributes.map((k) => attr(k, q.viewAttributes?.[k])).join("") +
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
// Only remove provenance attributes on the opening fetch tag. Preserve even
// XML-only queries byte for byte elsewhere, including embedded literal text.
export function withoutViewIds(xml: string) {
  return xml.replace(
    /^(\s*(?:<\?xml[^?]*\?>\s*)?<fetch\b)((?:"[^"]*"|'[^']*'|[^"'<>])*)(?=>)/,
    (_tag, head: string, attrs: string) =>
      head +
      attrs.replace(
        /"[^"]*"|'[^']*'|\s+(?:savedqueryid|userqueryid)\s*=\s*(?:"[^"]*"|'[^']*')/g,
        (part) =>
          part.trimStart().startsWith("'") || part.trimStart().startsWith('"')
            ? part
            : "",
      ),
  );
}
function root(xml: string) {
  xml = withoutViewIds(xml);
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
// Indent element boundaries without rewriting conditions, lookup annotations
// or whitespace inside <value> elements.
export function formatView(xml: string) {
  const fetch = root(xml);
  function indent(element: El, depth: number) {
    const nodes = children(element);
    if (!nodes.length) return;
    const doc = element.ownerDocument!;
    for (const node of Array.from(element.childNodes)) {
      if (node.nodeType === 3 && !node.textContent?.trim())
        element.removeChild(node);
    }
    const prefix = "\n" + "  ".repeat(depth);
    for (const child of nodes) {
      element.insertBefore(doc.createTextNode(prefix + "  "), child);
      indent(child, depth + 1);
    }
    element.appendChild(doc.createTextNode(prefix));
  }
  indent(fetch, 0);
  return fetch.toString();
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
  function readGroup(e: El, nodes = children(e)): Group {
    allow(e, "type");
    if (!["", "and", "or"].includes(get(e, "type"))) unsupported("type");
    return {
      logic: get(e, "type") === "or" ? "or" : "and",
      items: nodes.map((x) => {
        if (x.tagName === "filter") return readGroup(x);
        if (x.tagName !== "condition") unsupported(x.tagName);
        allow(x, "attribute operator value entityname uiname uitype");
        const token = get(x, "operator");
        const op = token === "neq" ? "ne" : token;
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
  function readLink(s: Source, x: El, exclude = false) {
    allow(x, "name from to alias link-type intersect visible");
    const n = get(x, "name");
    const via = bool(x, "intersect");
    const exists = get(x, "link-type") === "exists";
    const node = via ? children(x)[0] : x;
    if (
      via &&
      (children(x).length !== 1 ||
        node.tagName !== "link-entity" ||
        get(node, "link-type") !==
          (exists || exclude ? "inner" : get(x, "link-type")) ||
        get(x, "alias") ||
        x.hasAttribute("visible"))
    )
      unsupported("intersect");
    if (via) allow(node, "name from to alias link-type visible");
    const a = get(node, "alias");
    if (
      !a ||
      !(exclude && !via
        ? get(node, "link-type") === "not any"
        : ["", "outer", "inner", "exists"].includes(get(node, "link-type"))) ||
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
      ...(exists ? { exists: true } : {}),
      ...(exclude ? { exclude: true } : {}),
      visible: get(node, "visible") || undefined,
      links: [],
      filter: group(),
      via: via
        ? { table: n, left: get(x, "from"), right: get(node, "to") }
        : undefined,
    };
    s.links.push(l);
    read(l, node, a);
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
        const nodes = children(x);
        const anti = nodes.filter(
          (n) =>
            n.tagName === "link-entity" && get(n, "link-type") === "not any",
        );
        if (anti.length && get(x, "type") === "or")
          unsupported("OR with not any");
        const rest = nodes.filter((n) => !anti.includes(n));
        const fields = readGroup(x, rest);
        s.filter =
          anti.length && fields.items.length === 1 && "items" in fields.items[0]
            ? fields.items[0]
            : fields;
        for (const node of anti) readLink(s, node, true);
        filtered = true;
      } else if (x.tagName === "link-entity") {
        readLink(s, x);
      } else unsupported(x.tagName);
    }
  }
  try {
    allow(
      r,
      viewAttributes.join(" ") + " distinct aggregate savedqueryid userqueryid",
    );
    for (const k of viewAttributes) {
      if (r.hasAttribute(k)) (q.viewAttributes ??= {})[k] = get(r, k);
    }
    if (get(r, "output-format") && get(r, "output-format") !== "xml-platform")
      unsupported("output-format");
    if (get(r, "mapping") && get(r, "mapping") !== "logical")
      unsupported("mapping");
    allow(entity, "name");
    read(q, entity);
    restoreLookups(q);
    if (invalidExists(q))
      unsupported("EXISTS / NOT ANY cannot return linked columns");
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
  xml = withoutViewIds(xml);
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
