import { useEffect, useState } from "react";
import {
  Add16Regular,
  ChevronUp16Regular,
  ChevronDown16Regular,
  Copy16Regular,
  Delete16Regular,
} from "@fluentui/react-icons";
import { Relationship, linkLabel } from "./Related";
import { Picker, useT, type Option } from "../ui";
import { lookupType, type Field, type Client, type Table } from "../types";
import {
  group,
  key,
  links,
  projectedLinks,
  linkUsage,
  multi,
  none,
  ops,
  relative,
  resolve,
  type Catalog,
  type Query,
  type Source,
  type Link,
  type Group,
  type Condition,
} from "./query";
export type Props = {
  q: Query;
  meta: Catalog;
  tables: Table[];
  client: Client;
  change: () => void;
  openColumns: (alias?: string) => void;
  logical: boolean;
};
import { operatorLabels, fiscalPairs } from "./operators";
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
  if (f.options?.length) {
    const display = (v: string) => {
      const name = f.options!.find(([code]) => code === v)?.[1];
      return name && name !== v
        ? name + " (" + v + ")"
        : t("Code ", "Код ") + v;
    };
    const choices: Option[] = f.options.map(([v]) => [v, display(v)]);
    if (!list)
      return (
        <Picker
          label={title}
          value={
            f.type === "Boolean" && value === "true"
              ? "1"
              : f.type === "Boolean" && value === "false"
                ? "0"
                : value
          }
          options={choices}
          change={update}
        />
      );
    return (
      <div className="choice-list">
        {c.values.map((v, i) => (
          <button
            key={i}
            aria-label={t("Remove ", "Убрать ") + display(v)}
            title={display(v)}
            onClick={() => {
              c.values.splice(i, 1);
              p.change();
            }}
          >
            <span>{display(v)}</span> ×
          </button>
        ))}
        {choices.some(([v]) => !c.values.includes(v)) && (
          <Picker
            label={t("Add value", "Добавить значение")}
            value=""
            options={choices.filter(([v]) => !c.values.includes(v))}
            change={(v) => {
              c.values.push(v);
              p.change();
            }}
          />
        )}
      </div>
    );
  }
  if (fiscalPairs.includes(c.op))
    return (
      <div className="values">
        {[t("Period", "Период"), t("Year", "Год")].map((name, i) => (
          <input
            key={name}
            aria-label={name}
            placeholder={name}
            type="number"
            min={1}
            value={c.values[i] || ""}
            onChange={(e) => {
              const pair = [c.values[0] || "", c.values[1] || ""];
              pair[i] = e.target.value;
              c.values = pair;
              p.change();
            }}
          />
        ))}
      </div>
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
                if (list) c.values = [c.values[0] || "", c.values[1] || ""];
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
    </div>
  );
}
export function Actions<T>({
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
export const fieldOptions = (p: Props, table: string): Option[] =>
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
  after,
  postFilters,
}: {
  g: Group;
  s: Source;
  p: Props;
  depth?: number;
  after?: Link;
  postFilters?: Map<Link, Group>;
}) {
  const t = useT(),
    { q, change, meta } = p;
  const options = fieldOptions(p, s.name);
  const sources: Option[] = [];
  if (s === q && (depth || !postFilters)) {
    for (const l of projectedLinks(q)) {
      sources.push([
        l.alias,
        t("After join", "После связи") + " · " + linkLabel(p, l),
      ]);
      for (const [k, n] of fieldOptions(p, l.name))
        options.push([
          l.alias + "." + k,
          t("After join", "После связи") + " · " + linkLabel(p, l) + " · " + n,
          t("After join", "После связи"),
        ]);
    }
    if (sources.length)
      sources.unshift([
        "",
        t("Main table", "Основная таблица") +
          " · " +
          (p.tables.find((x) => x.name === s.name)?.label || s.name),
      ]);
  }
  const add = () => {
    const f = meta[s.name]?.fields[0];
    if (f) {
      g.items.push({
        field: f.name,
        op: ops(f.type)[0],
        values: [],
        entity: after?.alias,
      });
      change();
    }
  };
  return (
    <div className={"group " + (depth ? "nested" : "")}>
      <div>
        {after ? (
          <span className="logic post-logic">{t("AND", "И")}</span>
        ) : (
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
        )}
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
                sources={sources}
                options={options}
                value={
                  after
                    ? c.field
                    : [c.entity, c.field].filter(Boolean).join(".")
                }
                change={(v) => {
                  const parts = v.split(".");
                  c.field = parts.pop()!;
                  c.entity = after?.alias || parts[0];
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
                    {t(...operatorLabels(o))}
                  </option>
                ))}
              </select>
              <Value
                key={[c.entity, c.field, c.op].join(".")}
                c={c}
                f={f}
                p={p}
              />
              {actions}
            </div>
          );
        })}
        <div className="row additions">
          <button onClick={add}>
            <Add16Regular />
            {after
              ? t("Condition on results", "Условие для результата")
              : s !== q && !depth
                ? t("Condition for ", "Условие для «") +
                  (p.logical
                    ? s.name
                    : p.tables.find((x) => x.name === s.name)?.label ||
                      s.name) +
                  t("", "»")
                : t("Condition", "Условие")}
          </button>
          {!after && (
            <button
              onClick={() => {
                g.items.push({ ...group(), logic: "or" });
                change();
              }}
            >
              <Add16Regular />
              {t("Group", "Группа")}
            </button>
          )}
          {!depth && !after && <Relationship p={p} s={s} />}
        </div>
        {!depth &&
          !after &&
          s.links.map((l, i) => (
            <div className="related" key={i}>
              <div className="link-head">
                <Relationship p={p} s={s} link={l} />
                <Actions
                  keep={linkUsage(q, l).filters}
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
              <Filters g={l.filter} s={l} p={p} postFilters={postFilters} />
              {postFilters?.has(l) && (
                <details
                  className="post-filters"
                  open={postFilters.get(l)!.items.length > 0 || undefined}
                >
                  <summary>
                    {t("After join", "После связи")} ·{" "}
                    {t("Filter the result", "Фильтр результата")}
                  </summary>
                  <p>
                    {t(
                      "These conditions apply to the resulting rows, including empty related fields. To find records without matches, select No matches above.",
                      "Эти условия проверяют готовые строки, включая пустые связанные поля. Чтобы найти записи без пары, выберите «Нет совпадений» выше.",
                    )}
                  </p>
                  <Filters p={p} s={l} g={postFilters.get(l)!} after={l} />
                </details>
              )}
            </div>
          ))}
      </div>
    </div>
  );
}
export function Builder(p: Props) {
  const root = p.q.filter;
  // Only direct AND predicates can be presented separately without changing grouping.
  if (root.logic !== "and") return <Filters p={p} g={root} s={p.q} />;
  const postFilters = new Map(projectedLinks(p.q).map((l) => [l, group()]));
  const primary = group();
  for (const item of root.items) {
    const source =
      "items" in item
        ? undefined
        : [...postFilters.keys()].find((l) => l.alias === item.entity);
    (source ? postFilters.get(source)! : primary).items.push(item);
  }
  const change = () => {
    root.logic = primary.logic;
    root.items = [
      ...primary.items,
      ...[...postFilters.values()].flatMap((g) => g.items),
    ];
    p.change();
  };
  return (
    <Filters
      p={{ ...p, change }}
      g={primary}
      s={p.q}
      postFilters={postFilters}
    />
  );
}
