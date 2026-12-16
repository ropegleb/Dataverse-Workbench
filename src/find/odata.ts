import {
  identifier,
  lookupType,
  numeric,
  type Field,
  type Table,
  type Lang,
} from "../types";
import {
  resolve,
  validate,
  type Catalog,
  type Query,
  type Condition,
  type Group,
} from "./query";
import {
  none,
  multi,
  relative,
  queryFunctions,
  fiscalPairs,
} from "./operators";

const messages = {
  aggregate: [
    "This query calculates totals. Switch to individual rows to create an OData URL.",
    "Запрос рассчитывает итоги. Для ссылки OData выберите режим «Отдельные записи».",
  ],
  distinct: [
    "Removing duplicate rows can change which IDs are returned. Turn off “Remove duplicates” to create a URL.",
    "Удаление повторов меняет набор возвращаемых идентификаторов. Для ссылки снимите флажок «Убрать повторы».",
  ],
  link: [
    "Related tables can change which rows are returned. Remove the relationship or run this query as FetchXML.",
    "Связанные таблицы влияют на состав строк. Удалите связь или выполните запрос через FetchXML.",
  ],
  alias: [
    "A column has a custom alias. Remove its alias in FetchXML to use the original field name.",
    "Столбцу задан псевдоним. Уберите атрибут alias в FetchXML, чтобы использовать исходное имя поля.",
  ],
  sort: [
    "Sorting by this field can use different labels or codes. Remove this sort or choose a text field.",
    "При сортировке этого поля могут использоваться разные подписи и коды. Уберите сортировку или выберите текстовое поле.",
  ],
  pattern: [
    "This pattern cannot be translated exactly. Use a simple prefix, suffix or substring, for example %shop%.",
    "Шаблон нельзя перенести без изменения результата. Используйте начало, конец или часть строки, например %магазин%.",
  ],
  date: [
    "The time zone is ambiguous. Include an explicit time offset or choose a calendar operator such as On.",
    "Часовой пояс не указан. Укажите смещение времени или выберите календарное условие, например «В дату».",
  ],
  field: [
    "This field type has no safe equivalent in this converter. Run the original FetchXML.",
    "Для этого типа поля нет точного преобразования. Выполните исходный FetchXML.",
  ],
  table: [
    "Select a table and wait for its fields to load.",
    "Выберите таблицу и дождитесь загрузки полей.",
  ],
  empty: [
    "A filter group is empty. Add a condition or remove the empty group.",
    "В группе нет условий. Добавьте условие или удалите пустую группу.",
  ],
  length: [
    "The encoded URL exceeds 32 KB. Shorten the list of values or select fewer columns.",
    "Длина ссылки превышает 32 КБ. Сократите список значений или выберите меньше столбцов.",
  ],
  xml: [
    "This FetchXML feature is unavailable in the URL converter. Run the original query or remove the indicated clause.",
    "Конвертер не поддерживает эту часть FetchXML. Выполните исходный запрос или уберите указанный элемент.",
  ],
  syntax: [
    "Correct the error in the FetchXML tab before creating a URL.",
    "Исправьте ошибку на вкладке FetchXML, затем создайте ссылку.",
  ],
  invalid: [
    "Check the selected fields, operators and values before creating a URL.",
    "Проверьте выбранные поля, операторы и значения условий.",
  ],
} as const;
export class ConversionIssue extends Error {
  constructor(
    public kind: keyof typeof messages,
    public detail = "",
  ) {
    super(kind);
  }
}
export function explain(issue: unknown, lang: Lang) {
  const err =
    issue instanceof ConversionIssue
      ? issue
      : new ConversionIssue(
          "invalid",
          issue instanceof Error ? issue.message : "",
        );
  return {
    message: messages[err.kind][lang === "ru" ? 1 : 0],
    detail: err.detail,
  };
}
const quote = (s: string) => "'" + s.replaceAll("'", "''") + "'";
const encode = (s: string) => encodeURIComponent(s).replaceAll("'", "%27");
const label = (f: Field) =>
  f.label === f.name ? f.name : f.label + " (" + f.name + ")";
function literal(f: Field, v: string) {
  if (f.type === "Boolean") return String(v === "1" || v === "true");
  if (numeric(f.type) || ["State", "Status", "Picklist"].includes(f.type))
    return v;
  if (lookupType(f.type) || f.type === "Uniqueidentifier")
    return v.replace(/^\{|\}$/g, "");
  if (f.type === "DateTime") {
    if (f.behavior === "DateOnly" && /^\d{4}-\d\d-\d\d$/.test(v)) return v;
    if (
      /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?$/i.test(v)
    ) {
      const iso = v.length === 16 ? v + ":00" : v;
      if (/(Z|[+-]\d\d:\d\d)$/i.test(iso)) return iso;
      if (f.behavior === "TimeZoneIndependent") return iso + "Z";
    }
    throw new ConversionIssue("date", label(f));
  }
  if (["String", "Memo", "EntityName"].includes(f.type)) return quote(v);
  throw new ConversionIssue("field", label(f));
}
function pattern(f: Field, property: string, op: string, v: string) {
  const negative = op.startsWith("not-");
  let test: string;
  if (op.endsWith("like")) {
    const s = v.replace(/^%+|%+$/g, "");
    if (s.includes("[") || /[%_]/.test(s))
      throw new ConversionIssue("pattern", label(f));
    if (!s)
      return negative
        ? "(" + property + " ne null and " + property + " eq null)"
        : property + " ne null";
    const fn = v.startsWith("%")
      ? v.endsWith("%")
        ? "contains"
        : "endswith"
      : v.endsWith("%")
        ? "startswith"
        : "";
    test = fn
      ? fn + "(" + property + "," + quote(s) + ")"
      : property + " eq " + quote(s);
  } else {
    const fn =
      op.startsWith("begin") || op === "not-begin-with"
        ? "startswith"
        : "endswith";
    test = fn + "(" + property + "," + quote(v) + ")";
  }
  return negative ? "(" + property + " ne null and not (" + test + "))" : test;
}
export function odata(origin: string, t: Table, q: Query, m: Catalog) {
  if (!identifier.test(t.set) || t.name !== q.name || !m[q.name])
    throw new ConversionIssue("table");
  if (q.aggregate) throw new ConversionIssue("aggregate");
  const joined = [...q.links, ...(q.lookups ?? [])];
  if (joined.length)
    throw new ConversionIssue("link", joined.map((l) => l.name).join(", "));
  if (q.distinct && !q.columns.some((c) => c.name === t.key))
    throw new ConversionIssue("distinct");
  if (q.columns.some((c) => c.alias)) throw new ConversionIssue("alias");
  validate(q, m);
  const field = (name: string) => resolve(q, m, name)!;
  const prop = (name: string) =>
    lookupType(field(name).type) ? "_" + name + "_value" : name;
  function condition(c: Condition | Group): string {
    if ("items" in c) {
      if (!c.items.length) throw new ConversionIssue("empty");
      return "(" + c.items.map(condition).join(" " + c.logic + " ") + ")";
    }
    if (c.entity) throw new ConversionIssue("link", c.entity);
    const f = field(c.field),
      p = prop(c.field),
      op = c.op,
      v = c.values[0];
    if (op === "null" || op === "not-null")
      return p + (op === "null" ? " eq null" : " ne null");
    if (["eq", "ne", "gt", "lt", "ge", "le"].includes(op)) {
      const cmp = p + " " + op + " " + literal(f, v);
      return op === "ne" ? "(" + p + " ne null and " + cmp + ")" : cmp;
    }
    if (
      [
        "like",
        "not-like",
        "begins-with",
        "not-begin-with",
        "ends-with",
        "not-end-with",
      ].includes(op)
    )
      return pattern(f, p, op, v);
    const spec = queryFunctions[op];
    if (!spec) throw new ConversionIssue("field", label(f));
    const args = ["PropertyName=" + quote(f.name)];
    const values =
      lookupType(f.type) || f.type === "Uniqueidentifier"
        ? c.values.map((value) => value.replace(/^\{|\}$/g, ""))
        : c.values;
    if (fiscalPairs.includes(op))
      args.push(
        "PropertyValue1=" + c.values[0],
        "PropertyValue2=" + c.values[1],
      );
    else if (multi.includes(op))
      args.push("PropertyValues=" + JSON.stringify(values));
    else if (!none.includes(op))
      args.push(
        "PropertyValue=" + (relative.includes(op) ? v : quote(values[0])),
      );
    return "Microsoft.Dynamics.CRM." + spec[0] + "(" + args.join(",") + ")";
  }
  const parts = [
    "$select=" +
      [...new Set([...q.columns.map((c) => prop(c.name)), t.key])].join(","),
  ];
  if (q.filter.items.length)
    parts.push("$filter=" + encode(condition(q.filter)));
  if (q.orders.length)
    parts.push(
      "$orderby=" +
        q.orders
          .map((o) => {
            const f = field(o.key);
            if (
              lookupType(f.type) ||
              ["State", "Status", "Picklist", "MultiSelectPicklist"].includes(
                f.type,
              )
            )
              throw new ConversionIssue("sort", label(f));
            return prop(o.key) + (o.desc ? "%20desc" : "%20asc");
          })
          .join(","),
    );
  const url = origin + "/api/data/v9.2/" + t.set + "?" + parts.join("&");
  if (url.length > 32768) throw new ConversionIssue("length");
  return url;
}
