import { useEffect, useState } from "react";
import {
  Add16Regular,
  ChevronUp16Regular,
  ChevronDown16Regular,
  Copy16Regular,
  Delete16Regular,
  BranchFork20Regular,
  ReOrderDotsVertical16Regular,
} from "@fluentui/react-icons";
import { Picker, useT, type Option } from "../ui";
import { lookupType, type Field, type Client, type Table } from "../types";
import {
  aggregates,
  group,
  key,
  links,
  multi,
  none,
  ops,
  relative,
  resolve,
  type Catalog,
  type Query,
  type Source,
  type Group,
  type Condition,
  type Column,
} from "./query";
export type Props = {
  q: Query;
  meta: Catalog;
  tables: Table[];
  client: Client;
  change: () => void;
  logical: boolean;
};
const words: Record<string, [string, string]> = {
  eq: ["Equals", "Равно"],
  ne: ["Does not equal", "Не равно"],
  gt: ["Greater than", "Больше"],
  lt: ["Less than", "Меньше"],
  ge: ["Greater or equal", "Больше или равно"],
  le: ["Less or equal", "Меньше или равно"],
  "last-x-days": ["Last X days", "За последние X дней"],
  "next-x-days": ["Next X days", "В следующие X дней"],
  "olderthan-x-months": ["Older than X months", "Старше X месяцев"],
  "not-null": ["Contains data", "Содержит данные"],
  null: ["No data", "Нет данных"],
  "eq-userid": ["Current user", "Текущий пользователь"],
  "ne-userid": ["Not current user", "Не текущий пользователь"],
  "ends-with": ["Ends with", "Заканчивается на"],
  "begins-with": ["Starts with", "Начинается с"],
  between: ["Between", "Между"],
  in: ["In list", "В списке"],
  on: ["On", "В дату"],
  "on-or-after": ["On or after", "Не ранее"],
  "on-or-before": ["On or before", "Не позднее"],
  today: ["Today", "Сегодня"],
  yesterday: ["Yesterday", "Вчера"],
  tomorrow: ["Tomorrow", "Завтра"],
  "not-in": ["Not in list", "Не в списке"],
  "this-month": ["This month", "В этом месяце"],
  "this-year": ["This year", "В этом году"],
  "last-month": ["Last month", "В прошлом месяце"],
  "not-between": ["Outside range", "Вне диапазона"],
  "contain-values": ["Contains values", "Содержит значения"],
  "not-contain-values": ["Excludes values", "Не содержит значения"],
  like: ["Like (%)", "По шаблону (%)"],
  "not-like": ["Not like (%)", "Не по шаблону (%)"],
};
function Value({ c, f, p }: { c: Condition; f: Field; p: Props }) {
  const t = useT(),
    [term, search] = useState(""),
    [results, set] = useState<[string, string][]>([]),
    [target, choose] = useState(f.targets?.[0] || "");
  const [fail, error] = useState("");
  const table = p.tables.find((x) => x.name === target);
  useEffect(() => {
    let live = true;
    set([]);
    error("");
    if (!term || !table) return;
    const timer = setTimeout(
      () =>
        p.client
          .lookup(table, term)
          .then((r) => {
            if (live) set(r);
          })
          .catch((e) => {
            if (live) error(e.message);
          }),
      300,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [table, term, p.client]);
  const list = multi.includes(c.op),
    value = c.values.join(", ");
  const update = (v: string) => {
    c.values = list ? v.split(",").map((x) => x.trim()) : [v];
    p.change();
  };
  if (none.includes(c.op)) return <span />;
  const title = t("Value", "Значение");
  if (f.options?.length && !list)
    return (
      <Picker
        label={title}
        value={value}
        options={f.options.map(([v, n]) => [v, n, v])}
        change={update}
      />
    );
  if (f.type === "DateTime" && !relative.includes(c.op)) {
    const local = f.behavior === "UserLocal" && !c.op.startsWith("on");
    const dateOnly = f.behavior === "DateOnly" || c.op.startsWith("on");
    return (
      <div className="values">
        {Array.from({ length: list ? 2 : 1 }, (_, i) => {
          const v = c.values[i] || "";
          let shown = v;
          if (local && v && Number.isFinite(Date.parse(v))) {
            const d = new Date(v);
            shown = new Date(+d - d.getTimezoneOffset() * 60000).toISOString();
          }
          return (
            <input
              aria-label={title}
              key={i}
              title={
                local
                  ? Intl.DateTimeFormat().resolvedOptions().timeZone
                  : f.behavior
              }
              type={dateOnly ? "date" : "datetime-local"}
              value={shown.slice(0, dateOnly ? 10 : 16)}
              onChange={(e) => {
                const v = e.target.value;
                c.values[i] = v && local ? new Date(v).toISOString() : v;
                p.change();
              }}
            />
          );
        })}
      </div>
    );
  }
  const lookup = lookupType(f.type);
  return (
    <div className="values">
      {lookup && table && (
        <>
          <select
            aria-label="Target"
            value={target}
            onChange={(e) => choose(e.target.value)}
          >
            {f.targets?.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <input
            placeholder={t("Find…", "Найти…")}
            value={term}
            onChange={(e) => search(e.target.value)}
          />
          {fail && <small>{fail}</small>}
          {results.length > 0 && (
            <Picker
              label={t("Matches", "Найдено")}
              value=""
              options={results.map(([v, n]) => [v, n, v])}
              change={(v) => {
                update(list && value ? value + "," + v : v);
                search("");
              }}
            />
          )}
        </>
      )}
      <input
        aria-label={title}
        placeholder={
          list ? t("Comma-separated", "Через запятую") : lookup ? "GUID" : title
        }
        value={value}
        onChange={(e) => update(e.target.value)}
      />
      {list && !!f.options?.length && (
        <Picker
          label="+"
          value=""
          options={f.options.map(([v, n]) => [v, n, v])}
          change={(v) => update(value ? value + "," + v : v)}
        />
      )}
    </div>
  );
}
function Actions<T>({
  items,
  i,
  change,
  copy,
  remove,
  keep,
}: {
  keep?: boolean;
  items: T[];
  i: number;
  change: () => void;
  copy?: () => void;
  remove?: () => void;
}) {
  const t = useT();
  function move(n: number) {
    items.splice(i + n, 0, ...items.splice(i, 1));
    change();
  }
  return (
    <div className="actions row">
      <button
        disabled={!i}
        title={t("Move up", "Выше")}
        onClick={() => move(-1)}
      >
        <ChevronUp16Regular />
      </button>
      <button
        disabled={i === items.length - 1}
        title={t("Move down", "Ниже")}
        onClick={() => move(1)}
      >
        <ChevronDown16Regular />
      </button>
      {copy && (
        <button title={t("Duplicate", "Дублировать")} onClick={copy}>
          <Copy16Regular />
        </button>
      )}
      <button
        disabled={keep}
        title={t("Remove", "Удалить")}
        onClick={() => {
          items.splice(i, 1);
          remove?.();
          change();
        }}
      >
        <Delete16Regular />
      </button>
    </div>
  );
}
const fieldOptions = (p: Props, table: string): Option[] =>
  (p.meta[table]?.fields || []).map((f) => [
    f.name,
    p.logical ? f.name : f.label,
    f.name,
  ]);
function Filters({
  g,
  s,
  p,
  depth = 0,
}: {
  g: Group;
  s: Source;
  p: Props;
  depth?: number;
}) {
  const t = useT(),
    { q, change, meta } = p;
  const options = fieldOptions(p, s.name);
  if (s === q)
    for (const l of links(q))
      for (const [k, n] of fieldOptions(p, l.name))
        options.push([
          l.alias + "." + k,
          l.alias + " · " + n,
          t("After join", "После связи"),
        ]);
  const add = () => {
    const f = meta[s.name]?.fields[0];
    if (f) {
      g.items.push({ field: f.name, op: ops(f.type)[0], values: [] });
      change();
    }
  };
  return (
    <div className={"group " + (depth ? "nested" : "")}>
      <div>
        <select
          aria-label={t("Match", "Логика")}
          className={"logic " + g.logic}
          value={g.logic}
          onChange={(e) => {
            g.logic = e.target.value as Group["logic"];
            change();
          }}
        >
          <option value="and">{t("AND", "И")}</option>
          <option value="or">{t("OR", "ИЛИ")}</option>
        </select>
      </div>
      <div className="conditions">
        {g.items.map((c, i) => {
          const actions = (
            <Actions
              items={g.items}
              i={i}
              change={change}
              copy={() => {
                g.items.splice(i + 1, 0, structuredClone(c));
                change();
              }}
            />
          );
          if ("items" in c)
            return (
              <div className="row sub" key={i}>
                <Filters g={c} s={s} depth={depth + 1} p={p} />
                {actions}
              </div>
            );
          const f = meta[
            c.entity
              ? links(q).find((x) => x.alias === c.entity)?.name || ""
              : s.name
          ]?.fields.find((x) => x.name === c.field) || {
            name: c.field,
            type: "String",
            label: c.field,
          };
          return (
            <div className="condition" key={i}>
              <Picker
                label={t("Field", "Поле")}
                options={options}
                value={[c.entity, c.field].filter(Boolean).join(".")}
                change={(v) => {
                  const parts = v.split(".");
                  c.field = parts.pop()!;
                  c.entity = parts[0];
                  c.op = ops(
                    resolve(
                      q,
                      meta,
                      c.field,
                      c.entity || ("alias" in s ? String(s.alias) : undefined),
                    )?.type || "String",
                  )[0];
                  c.values = [];
                  change();
                }}
              />
              <select
                aria-label={t("Operator", "Оператор")}
                value={c.op}
                onChange={(e) => {
                  c.op = e.target.value;
                  c.values = [];
                  change();
                }}
              >
                {[...new Set([...ops(f.type), c.op])].map((o) => (
                  <option key={o} value={o}>
                    {words[o] ? t(...words[o]) : o}
                  </option>
                ))}
              </select>
              <Value key={c.field + c.op} c={c} f={f} p={p} />
              {actions}
            </div>
          );
        })}
        <div className="row additions">
          <button onClick={add}>
            <Add16Regular />
            {t("Condition", "Условие")}
          </button>
          <button
            onClick={() => {
              g.items.push({ ...group(), logic: "or" });
              change();
            }}
          >
            <Add16Regular />
            {t("Group", "Группа")}
          </button>
          {!depth && (
            <Picker
              icon={<BranchFork20Regular />}
              label={t("Related table", "Связанная таблица")}
              value=""
              options={(meta[s.name]?.relations || []).map((r, i) => [
                String(i),
                r.kind +
                  " · " +
                  (p.tables.find((x) => x.name === r.table)?.label || r.table),
                r.name,
              ])}
              change={(v) => {
                const r = meta[s.name].relations[+v],
                  table = p.tables.find((x) => x.name === r.table);
                if (!table) {
                  alert(t("Unavailable table", "Таблица недоступна"));
                  return;
                }
                let n = 1;
                while (links(q).some((l) => l.alias === r.table + n)) n++;
                s.links.push({
                  name: r.table,
                  alias: r.table + n,
                  outer: false,
                  via: r.via,
                  from: r.from || table.key,
                  to: r.to || p.tables.find((x) => x.name === s.name)!.key,
                  links: [],
                  filter: group(),
                });
                change();
              }}
            />
          )}
        </div>
        {!depth &&
          s.links.map((l, i) => (
            <div className="related" key={i}>
              <div className="row">
                <strong>
                  {p.tables.find((x) => x.name === l.name)?.label || l.name}
                </strong>
                <select
                  aria-label="Join"
                  value={l.outer ? "outer" : "inner"}
                  onChange={(e) => {
                    l.outer = e.target.value === "outer";
                    change();
                  }}
                >
                  <option value="inner">Inner</option>
                  <option value="outer">Left outer</option>
                </select>
                <input
                  aria-label="Alias"
                  value={l.alias}
                  onChange={(e) => {
                    const old = l.alias;
                    l.alias = e.target.value;
                    rename(q, old, l.alias);
                    change();
                  }}
                />
                <small>
                  {t(
                    "Join filters · matches may repeat parent rows",
                    "Условия связи · строки могут повторяться",
                  )}
                </small>
                <span className="spacer" />
                <Actions
                  items={s.links}
                  i={i}
                  change={change}
                  remove={() => {
                    const aliases = [l, ...links(l)].map((x) => x.alias);
                    q.columns = q.columns.filter(
                      (c) => !aliases.includes(c.source || ""),
                    );
                    q.orders = q.orders.filter((o) =>
                      q.columns.some((c) => key(c) === o.key),
                    );
                  }}
                  copy={() => {
                    const clone = structuredClone(l);
                    const used = new Set(links(q).map((l) => l.alias));
                    for (const a of [clone, ...links(clone)]) {
                      while (used.has(a.alias)) a.alias += "_2";
                      used.add(a.alias);
                    }
                    s.links.splice(i + 1, 0, clone);
                    change();
                  }}
                />
              </div>
              <Filters g={l.filter} s={l} p={p} />
            </div>
          ))}
      </div>
    </div>
  );
}
function rename(q: Query, a: string, b: string) {
  for (const c of q.columns) if (c.source === a) c.source = b;
  for (const o of q.orders)
    if (o.key.startsWith(a + ".")) o.key = b + o.key.slice(a.length);
  function visit(g: Group) {
    for (const c of g.items)
      if ("items" in c) visit(c);
      else if (c.entity === a) c.entity = b;
  }
  visit(q.filter);
}
export function Builder(p: Props) {
  return <Filters p={p} g={p.q.filter} s={p.q} />;
}
export function Columns(p: Props) {
  const { q, change } = p,
    t = useT();
  const options = fieldOptions(p, q.name);
  for (const l of links(q))
    for (const [k, n] of fieldOptions(p, l.name))
      options.push([l.alias + "." + k, l.alias + " · " + n, k]);
  const toggle = (c: Column, i: number) => {
    c.fn = q.aggregate ? "count" : undefined;
    let n = i + 1;
    while (q.columns.some((col) => col !== c && col.alias === "value" + n)) n++;
    c.alias = q.aggregate ? "value" + n : undefined;
    c.date = undefined;
  };
  const selected = q.columns.map((c) =>
    [c.source, c.name].filter(Boolean).join("."),
  );
  return (
    <>
      <div className="row">
        <Picker
          label={t("Add column", "Добавить столбец")}
          value=""
          icon={<Add16Regular />}
          options={options.filter(
            (o) => q.aggregate || !selected.includes(o[0]),
          )}
          change={(k) => {
            const a = k.split("."),
              c = { name: a.pop()!, source: a[0] };
            toggle(c, q.columns.length);
            q.columns.push(c);
            change();
          }}
        />
        <label>
          <input
            type="checkbox"
            checked={q.distinct}
            disabled={q.aggregate}
            onChange={() => {
              q.distinct = !q.distinct;
              change();
            }}
          />
          Distinct
        </label>
        <label>
          <input
            type="checkbox"
            checked={q.aggregate}
            onChange={() => {
              q.aggregate = !q.aggregate;
              q.distinct = false;
              q.orders = [];
              q.columns.forEach(toggle);
              change();
            }}
          />
          {t("Aggregate", "Агрегация")}
        </label>
      </div>
      {q.aggregate && (
        <small>
          {t(
            "Standard limit: 50,000 input rows. Assign a unique alias to each column.",
            "Стандартный предел — 50 000 исходных строк. Укажите уникальные псевдонимы.",
          )}
        </small>
      )}
      <div className="columnlist">
        {q.columns.map((c, i) => {
          const f = resolve(q, p.meta, c.name, c.source);
          const order = q.orders.findIndex((o) => o.key === key(c));
          return (
            <div
              className="row"
              key={i}
              draggable
              onDragStart={(e) =>
                e.dataTransfer.setData("text/plain", String(i))
              }
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const n = Number(e.dataTransfer.getData("text/plain"));
                if (q.columns[n]) {
                  q.columns.splice(i, 0, ...q.columns.splice(n, 1));
                  change();
                }
              }}
            >
              <ReOrderDotsVertical16Regular />
              <span className="colname">
                {options.find((o) => o[0] === selected[i])?.[1] || selected[i]}
                <small>{selected[i]}</small>
              </span>
              {q.aggregate && (
                <>
                  <select
                    aria-label="Function"
                    value={c.fn}
                    onChange={(e) => {
                      c.fn = e.target.value;
                      c.date = undefined;
                      change();
                    }}
                  >
                    {aggregates(f?.type || "").map((a) => (
                      <option key={a} value={a}>
                        {t(
                          a,
                          (
                            {
                              group: "Группировать",
                              count: "Число строк",
                              countcolumn: "Непустые значения",
                              distinctcount: "Уникальные значения",
                              sum: "Сумма",
                              avg: "Среднее",
                              min: "Минимум",
                              max: "Максимум",
                            } as Record<string, string>
                          )[a],
                        )}
                      </option>
                    ))}
                  </select>
                  {f?.type === "DateTime" && c.fn === "group" && (
                    <select
                      aria-label="Date grouping"
                      value={c.date || ""}
                      onChange={(e) => {
                        c.date = e.target.value;
                        change();
                      }}
                    >
                      <option value="">—</option>
                      {[
                        "day",
                        "week",
                        "month",
                        "quarter",
                        "year",
                        "fiscal-period",
                        "fiscal-year",
                      ].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  )}
                  <input
                    aria-label="Alias"
                    value={c.alias}
                    onChange={(e) => {
                      const o = q.orders[order];
                      c.alias = e.target.value;
                      if (o) o.key = key(c);
                      change();
                    }}
                  />
                </>
              )}
              <select
                aria-label={t("Sort", "Сортировка")}
                value={order < 0 ? "" : q.orders[order].desc ? "desc" : "asc"}
                onChange={(e) => {
                  if (order >= 0) q.orders.splice(order, 1);
                  if (e.target.value)
                    q.orders.push({
                      key: key(c),
                      desc: e.target.value === "desc",
                    });
                  change();
                }}
              >
                <option value="">—</option>
                <option value="asc">↑ {order >= 0 ? order + 1 : ""}</option>
                <option value="desc">↓ {order >= 0 ? order + 1 : ""}</option>
              </select>
              <Actions
                keep={q.columns.length === 1}
                items={q.columns}
                i={i}
                change={change}
                remove={() => {
                  if (order >= 0) q.orders.splice(order, 1);
                }}
              />
            </div>
          );
        })}
      </div>
    </>
  );
}
