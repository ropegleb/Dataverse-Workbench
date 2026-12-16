import { useContext, useEffect, useState, type RefObject } from "react";
import {
  Add16Regular,
  ReOrderDotsVertical16Regular,
  Table20Regular,
  Calculator20Regular,
  BranchFork20Regular,
  Link20Regular,
} from "@fluentui/react-icons";
import { linkLabel } from "./Related";
import { CopyButton, Help, Language, Picker, useT, type Option } from "../ui";
import { identifier, lookupType, numeric } from "../types";
import { Actions, fieldOptions, type Props } from "./Builder";
import {
  aggregates,
  key,
  linkPaths,
  lookupJoin,
  pruneLookups,
  links,
  requiredJoins,
  resolve,
  type Column,
  type Catalog,
  type Query,
} from "./query";
import { calculationName, dateName } from "./summary";

type Projection = Pick<Query, "columns" | "orders" | "distinct" | "lookups">;
export type Presets = { rows?: Projection; totals?: Projection };
const refKey = (c: Column) => [c.source, c.name].filter(Boolean).join(".");
const projection = (q: Query): Projection =>
  structuredClone({
    columns: q.columns,
    orders: q.orders,
    distinct: q.distinct,
    lookups: q.lookups,
  });
function asColumn(k: string): Column {
  const parts = k.split(".");
  return { name: parts.pop()!, source: parts[0] };
}
export function Columns(
  p: Props & {
    initialSource: string;
    close: () => void;
    memory: RefObject<Presets>;
  },
) {
  const t = useT();
  const lang = useContext(Language);
  const [draft, set] = useState(() => structuredClone(p.q));
  const [presets] = useState(() => structuredClone(p.memory.current));
  const q = structuredClone(draft);
  const change = () => {
    pruneLookups(q);
    set(q);
  };
  const table = p.tables.find((t) => t.name === q.name)!;
  const [source, setSource] = useState(p.initialSource);
  const paths = linkPaths(q);
  const related = paths.map((path) => path.at(-1)!);
  const path = paths.find((path) => path.at(-1)!.alias === source) || [];
  const root = p.meta[q.name];
  const targets = new Map(p.tables.map((t) => [t.name, t]));
  const lookupFields = new Map(
    root?.fields.filter((f) => lookupType(f.type)).map((f) => [f.name, f]),
  );
  const relations = new Map(
    root?.relations
      .filter(
        (r) =>
          r.kind === "N:1" &&
          lookupFields.has(r.to) &&
          r.from &&
          targets.has(r.table),
      )
      .map((r) => [r.to + ":" + r.table, r]),
  );
  const lookupOptions: Option[] = Array.from(relations, ([id, r]): Option => {
    const target = targets.get(r.table)!;
    const field = lookupFields.get(r.to)!;
    const display = field.label + " → " + target.label;
    const names = r.to + " → " + target.name;
    return [
      id,
      p.logical ? names : display,
      p.logical ? display : names,
      r.name + " · " + target.schema,
    ];
  }).sort((a, b) => a[1].localeCompare(b[1], lang));
  const lookup = relations.get(source);
  // The preview join belongs only to this render's cloned draft until a field is added.
  const activeLink = lookup ? lookupJoin(q, lookup) : path.at(-1);
  const [extra, setExtra] = useState<Catalog>({});
  const [failed, setFailed] = useState<string[]>([]);
  const meta = { ...extra, ...p.meta };
  const missing = [
    ...new Set(
      q.lookups
        ?.map((l) => l.name)
        .filter((n) => !meta[n] && !failed.includes(n)),
    ),
  ].join(",");
  useEffect(() => {
    if (!missing) return;
    let live = true;
    for (const name of missing.split(",")) {
      p.client
        .meta(name, lang)
        .then((value) => {
          if (live) setExtra((prev) => ({ ...prev, [name]: value }));
        })
        .catch(() => {
          if (live) setFailed((prev) => [...prev, name]);
        });
    }
    return () => {
      live = false;
    };
  }, [missing, lang, p.client]);
  const selectedTable = activeLink?.name || q.name;
  const loading = !meta[selectedTable];
  const atLimit = links(q).reduce((sum, l) => sum + (l.via ? 2 : 1), 0) > 15;
  const blocked = path.find((l) => l.exclude);
  const pending = requiredJoins(q);
  const preview = new Set([...pending, ...path.filter((l) => l.exists)]);
  const options = blocked
    ? []
    : fieldOptions({ ...p, meta }, selectedTable).map(
        ([k, n, d]): [string, string, string?] => [
          activeLink ? activeLink.alias + "." + k : k,
          n,
          d,
        ],
      );
  const field = (c: Column) => resolve(q, meta, c.name, c.source);
  const title = (c: Column) => {
    const link = links(q).find((l) => l.alias === c.source);
    return (
      (link ? linkLabel({ ...p, q, meta }, link) + " · " : "") +
      (p.logical ? c.name : field(c)?.label || c.name)
    );
  };
  const count: Column = { name: table.key, fn: "count", alias: "row_count" };
  function switchMode(totals: boolean) {
    if (totals === q.aggregate) return;
    presets[q.aggregate ? "totals" : "rows"] = projection(q);
    const fallback = Array.from(new Set(q.columns.map(refKey))).map(asColumn);
    const saved = totals ? presets.totals : presets.rows;
    const next = saved?.columns.every(
      (c) =>
        saved.lookups?.some((l) => l.alias === c.source) ||
        (field(c) &&
          (!c.source ||
            paths.some(
              (path) =>
                path.at(-1)!.alias === c.source && !path.some((l) => l.exclude),
            ))),
    )
      ? saved
      : undefined;
    Object.assign(
      q,
      structuredClone(
        next || {
          columns: totals ? [count] : fallback,
          lookups: totals ? undefined : q.lookups,
          orders: [],
          distinct: false,
        },
      ),
    );
    q.aggregate = totals;
    change();
  }
  const groups = q.columns.filter((c) => c.fn === "group");
  const metrics = q.columns.filter((c) => c.fn !== "group");
  const nameFor = (c: Column) => {
    const base =
      (c.fn === "group" ? c.date || "by" : c.fn) +
      "_" +
      (c.source ? c.source + "_" : "") +
      c.name;
    let alias = c.fn === "count" ? "row_count" : base;
    for (
      let n = 2;
      q.columns.some((other) => other !== c && other.alias === alias);
      n++
    )
      alias = base + "_" + n;
    return alias;
  };
  function add(k: string, group: boolean) {
    const c = asColumn(k);
    if (q.aggregate) {
      c.fn = group
        ? "group"
        : numeric(field(c)?.type || "")
          ? "sum"
          : "countcolumn";
      if (group && field(c)?.type === "DateTime") c.date = "month";
      c.alias = nameFor(c);
    }
    q.columns.splice(group ? groups.length : q.columns.length, 0, c);
    change();
  }
  const invalid =
    q.aggregate &&
    q.columns.some(
      (c) =>
        !c.alias ||
        !identifier.test(c.alias) ||
        q.columns.some((other) => other !== c && other.alias === c.alias),
    );
  const duplicate =
    q.aggregate &&
    groups.some((c) =>
      groups.some(
        (other) =>
          other !== c && refKey(other) === refKey(c) && other.date === c.date,
      ),
    );
  const error = invalid
    ? t(
        "Use unique aliases beginning with a letter or underscore. Use only letters A–Z, numbers and underscores.",
        "Задайте разные псевдонимы из латинских букв, цифр и _. Не начинайте с цифры.",
      )
    : duplicate
      ? t(
          "Remove the repeated grouping or choose another date interval.",
          "Уберите повторяющуюся группировку или выберите другой интервал даты.",
        )
      : "";
  function rows(items: Column[], group = false) {
    return items.map((c, i) => {
      const order = q.orders.find((o) => o.key === key(c));
      const rank = order ? q.orders.indexOf(order) + 1 : "";
      const lookupColumn = q.lookups?.find((l) => l.alias === c.source);
      const type = field(c)?.type || "";
      const changeColumns = () => {
        q.columns = q.aggregate ? [...groups, ...metrics] : items;
        change();
      };
      const rename = (v: string) => {
        c.alias = v;
        if (order) order.key = key(c);
        change();
      };
      const summary = c.fn && c.fn !== "group";
      return (
        <div
          className="row column-item"
          key={i}
          draggable
          onDragStart={(e) =>
            e.dataTransfer.setData(
              "application/x-wb-column",
              JSON.stringify({ i, group }),
            )
          }
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const data = e.dataTransfer.getData("application/x-wb-column");
            if (!data) return;
            const from = JSON.parse(data);
            if (from.group === group && items[from.i]) {
              items.splice(i, 0, ...items.splice(from.i, 1));
              changeColumns();
            }
          }}
        >
          <ReOrderDotsVertical16Regular />
          <span className="colname" title={title(c)}>
            {c.fn === "count"
              ? t("All matching rows", "Все подходящие строки")
              : title(c)}
            <small title={refKey(c)}>
              {lookupColumn && !p.logical
                ? lookupColumn.name + "." + c.name
                : refKey(c)}
            </small>
          </span>
          {c.fn !== "count" && (
            <CopyButton
              text={c.name}
              label={
                t("Copy field name", "Скопировать имя поля") + " · " + c.name
              }
            />
          )}
          {summary && c.fn !== "count" && (
            <select
              aria-label={t("Calculation", "Расчёт")}
              value={c.fn}
              onChange={(e) => {
                c.fn = e.target.value;
                rename(nameFor(c));
              }}
            >
              {aggregates(type)
                .filter((a) => a !== "group" && a !== "count")
                .map((a) => (
                  <option key={a} value={a}>
                    {calculationName(a, t)}
                  </option>
                ))}
            </select>
          )}
          {c.fn === "count" && (
            <span className="count-label">{calculationName("count", t)}</span>
          )}
          {group && type === "DateTime" && (
            <select
              aria-label={t("Date grouping", "Интервал даты")}
              value={c.date || ""}
              onChange={(e) => {
                c.date = e.target.value;
                rename(nameFor(c));
              }}
            >
              {[
                "day",
                "week",
                "month",
                "quarter",
                "year",
                "fiscal-period",
                "fiscal-year",
              ].map((a) => (
                <option key={a} value={a}>
                  {dateName(a, t)}
                </option>
              ))}
            </select>
          )}
          <span className="spacer" />
          <select
            aria-label={t("Sort", "Сортировка")}
            value={order ? (order.desc ? "desc" : "asc") : ""}
            onChange={(e) => {
              if (order) q.orders.splice(q.orders.indexOf(order), 1);
              if (e.target.value)
                q.orders.push({ key: key(c), desc: e.target.value === "desc" });
              change();
            }}
          >
            <option value="">{t("Unsorted", "Без сортировки")}</option>
            <option value="asc">
              ↑ {t("Ascending", "По возрастанию")} {rank}
            </option>
            <option value="desc">
              ↓ {t("Descending", "По убыванию")} {rank}
            </option>
          </select>
          <Actions
            keep={group ? false : items.length === 1}
            items={items}
            i={i}
            change={changeColumns}
            remove={() => {
              if (order) q.orders.splice(q.orders.indexOf(order), 1);
            }}
          />
        </div>
      );
    });
  }
  const groupLabel = (c: Column) =>
    title(c) + (c.date ? " · " + dateName(c.date, t) : "");
  const totalLabel = (c: Column) =>
    calculationName(c.fn!, t) + (c.fn === "count" ? "" : " · " + title(c));
  return (
    <div className="column-config">
      <div className="view-modes">
        <button aria-pressed={!q.aggregate} onClick={() => switchMode(false)}>
          <Table20Regular />
          {t("Individual rows", "Отдельные записи")}
        </button>
        <button aria-pressed={q.aggregate} onClick={() => switchMode(true)}>
          <Calculator20Regular />
          {t("Summaries", "Итоги")}
        </button>
      </div>
      {(related.length > 0 || lookupOptions.length > 0) && (
        <div className="source-panel">
          <div
            className="row source-selector"
            role="group"
            aria-label={t("Field source", "Источник полей")}
          >
            <strong>{t("Field source", "Источник полей")}</strong>
            <button aria-pressed={!activeLink} onClick={() => setSource("")}>
              <Table20Regular />
              <span>
                {t("Main table", "Основная таблица")} ·{" "}
                {p.logical ? table.name : table.label}
              </span>
            </button>
            {lookupOptions.length > 0 && (
              <div
                className={lookup ? "lookup-source selected" : "lookup-source"}
              >
                <Picker
                  stacked
                  label={t("Lookup fields", "Поля по ссылке (Lookup)")}
                  icon={<Link20Regular />}
                  options={lookupOptions}
                  value={lookup ? source : ""}
                  change={setSource}
                />
              </div>
            )}
            {related.length > 0 && (
              <button
                aria-pressed={!!path.length}
                onClick={() =>
                  setSource(path.at(-1)?.alias || related[0].alias)
                }
              >
                <BranchFork20Regular />
                <span>
                  {t("Related table", "Связанная таблица")}
                  {related.length === 1 && " · " + linkLabel(p, related[0])}
                </span>
              </button>
            )}
            {!!path.length && related.length > 1 && (
              <select
                aria-label={t(
                  "Choose related table",
                  "Выбрать связанную таблицу",
                )}
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                {paths.map((path) => (
                  <option key={path.at(-1)!.alias} value={path.at(-1)!.alias}>
                    {path.map((l) => linkLabel(p, l)).join(" → ")}
                  </option>
                ))}
              </select>
            )}
          </div>
          {lookup && (
            <div className="source-note" role="status">
              {atLimit ? (
                t(
                  "This lookup would exceed the 15-link limit. Remove another relationship first.",
                  "Эта ссылка превысит лимит в 15 связей. Сначала уберите другую связь.",
                )
              ) : loading ? (
                failed.includes(selectedTable) ? (
                  <div className="row">
                    {t("Could not load fields.", "Не удалось загрузить поля.")}
                    <button
                      onClick={() =>
                        setFailed((prev) =>
                          prev.filter((n) => n !== selectedTable),
                        )
                      }
                    >
                      {t("Retry", "Повторить")}
                    </button>
                  </div>
                ) : (
                  t("Loading fields…", "Загрузка полей…")
                )
              ) : (
                t(
                  "Rows with an empty lookup stay in the results. The added columns will be blank.",
                  "Записи без ссылки останутся в результатах. Добавленные столбцы у них будут пустыми.",
                )
              )}
            </div>
          )}
          {blocked && (
            <div className="source-note" role="status">
              {t(
                "No matching fields are available because this relationship excludes matches. Change the mode in Filters for ",
                "В режиме «Нет совпадений» нет связанных данных для вывода. Смените режим в фильтрах для таблицы «",
              ) +
                linkLabel(p, blocked) +
                t(".", "».")}
            </div>
          )}
          {preview.size > 0 && (!blocked || pending.size > 0) && (
            <div className="source-note" role="status">
              <b>
                {[...(blocked ? pending : preview)]
                  .map((l) => linkLabel(p, l))
                  .join(", ")}
              </b>
              {" · "}
              {t(
                "If you add fields, Done will switch to one row per match. Parent records may repeat.",
                "Если добавить поля и нажать «Готово», будет по строке на совпадение. Основные записи могут повторяться.",
              )}
            </div>
          )}
        </div>
      )}
      {!q.aggregate ? (
        <>
          <div className="row config-line">
            <Picker
              disabled={!!blocked || loading || atLimit}
              icon={<Add16Regular />}
              label={t("Add column", "Добавить столбец")}
              value=""
              options={options.filter(
                (o) => !q.columns.some((c) => refKey(c) === o[0]),
              )}
              change={(v) => add(v, false)}
            />
            <span className="spacer" />
            <div className="row distinct">
              <label>
                <input
                  type="checkbox"
                  checked={q.distinct}
                  onChange={() => {
                    q.distinct = !q.distinct;
                    change();
                  }}
                />
                {t("Remove duplicates", "Убрать повторы")}
              </label>
              <Help
                label={t(
                  "How duplicate removal works",
                  "Как работает удаление повторов",
                )}
              >
                <b>Distinct</b> ·{" "}
                {t(
                  "Rows merge only if all selected values match. Select City alone to see each city once. A record ID keeps different contacts separate.",
                  "Строки объединяются, только если совпадают все выбранные значения. Выберите один столбец «Город», чтобы увидеть каждый город один раз. Добавьте ID контакта, чтобы различать людей из одного города.",
                )}
              </Help>
            </div>
          </div>
          <div className="columnlist">{rows(q.columns)}</div>
        </>
      ) : (
        <>
          <div className="columnlist summary-sections">
            <div className="row config-line">
              <strong>{t("Group by", "Группировать по")}</strong>
              <span className="spacer" />
              <Picker
                label={t("Add grouping", "Добавить группировку")}
                disabled={!!blocked || loading || atLimit}
                icon={<Add16Regular />}
                options={options.filter(
                  (o) => !groups.some((c) => refKey(c) === o[0] && !c.date),
                )}
                value=""
                change={(v) => add(v, true)}
              />
            </div>
            {!groups.length && (
              <small>
                {t(
                  "Leave empty for one total. Choose Owner to get one row per owner.",
                  "Без группировки получится один итог. Выберите «Ответственный», чтобы получить по одной строке на каждого сотрудника.",
                )}
              </small>
            )}
            {rows(groups, true)}
            <div className="row config-line">
              <strong>{t("Calculate", "Что посчитать")}</strong>
              <span className="spacer" />
              {!metrics.some((c) => c.fn === "count") && (
                <button
                  onClick={() => {
                    count.alias = nameFor(count);
                    q.columns.push(count);
                    change();
                  }}
                >
                  <Add16Regular />
                  {t("Row count", "Число строк")}
                </button>
              )}
              <Picker
                label={t("Add calculation", "Добавить расчёт")}
                disabled={!!blocked || loading || atLimit}
                icon={<Add16Regular />}
                options={options}
                value=""
                change={(v) => add(v, false)}
              />
            </div>
            {rows(metrics)}
            <small>
              {t(
                "Row count includes repeated matches. To count each record once, add its ID and choose Count unique values.",
                "Число строк включает повторные совпадения. Чтобы посчитать каждую запись один раз, добавьте её ID и выберите «Число уникальных значений».",
              )}
            </small>
            <details open={invalid || undefined}>
              <summary>{t("FetchXML aliases", "Псевдонимы FetchXML")}</summary>
              {q.columns.map((c, i) => (
                <label key={i}>
                  {c.fn === "group" ? groupLabel(c) : totalLabel(c)}
                  <input
                    aria-label={t("Alias", "Псевдоним")}
                    value={c.alias || ""}
                    onChange={(e) => {
                      const o = q.orders.find((o) => o.key === key(c));
                      c.alias = e.target.value;
                      if (o) o.key = key(c);
                      change();
                    }}
                  />
                </label>
              ))}
            </details>
          </div>
          <div className="summary-preview">
            <strong>{t("Result columns", "Столбцы результата")}</strong>
            <div>
              {groups.map((c, i) => (
                <span key={i}>{groupLabel(c)}</span>
              ))}
              {metrics.map((c, i) => (
                <b key={i}>{totalLabel(c)}</b>
              ))}
            </div>
            <small>
              {groups.length
                ? t(
                    "One row for each combination of groups.",
                    "Одна строка на каждую комбинацию значений группировки.",
                  )
                : t(
                    "One total row for the entire query.",
                    "Одна итоговая строка для всего запроса.",
                  )}{" "}
              {t(
                "Standard limit of 50,000 source rows.",
                "Стандартный лимит — 50 000 исходных строк.",
              )}
            </small>
          </div>
        </>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <div className="row">
        <span className="spacer" />
        <button className="bordered" onClick={p.close}>
          {t("Cancel", "Отмена")}
        </button>
        <button
          className="primary"
          disabled={!!error}
          onClick={() => {
            if (q.aggregate) q.columns = [...groups, ...metrics];
            pruneLookups(q);
            p.memory.current = {
              ...presets,
              [q.aggregate ? "totals" : "rows"]: projection(q),
            };
            for (const l of requiredJoins(q)) l.exists = false;
            if (JSON.stringify(q) !== JSON.stringify(p.q)) {
              Object.assign(p.q, q, { lookups: q.lookups });
              p.change();
            }
            p.close();
          }}
        >
          {t("Done", "Готово")}
        </button>
      </div>
    </div>
  );
}
