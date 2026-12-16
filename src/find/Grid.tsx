import { useEffect, useId, useState } from "react";
import { calculationName, dateName } from "./summary";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import {
  ArrowDownload20Regular,
  ArrowUp16Regular,
  ArrowDown16Regular,
  ChevronLeft16Regular,
  ChevronRight16Regular,
  Link16Regular,
  Open16Regular,
  Pin16Regular,
  Table20Regular,
  TableSettings20Regular,
  ArrowMaximize16Regular,
  ArrowMinimize16Regular,
} from "@fluentui/react-icons";
import {
  guid,
  numeric,
  type Mode,
  type Page,
  type Table,
  type Row,
} from "../types";
import { recordTarget } from "./record";
import { CopyButton, Dialog, useT } from "../ui";
import { key, links, resolve, type Query, type Catalog } from "./query";
import { linkLabel } from "./Related";
import { cell } from "./export";
export type Snapshot = {
  page: Page;
  index: number;
  xml: string;
  table: Table;
  query?: Query;
  size: number;
};
export const copy = (text: string) => navigator.clipboard.writeText(text);
export function keysOf(s: Snapshot) {
  return s.query
    ? s.query.columns.map(key)
    : [
        ...new Set(
          s.page.rows.flatMap((r) =>
            Object.keys(r).filter((k) => !k.includes("@")),
          ),
        ),
      ];
}
type Props = {
  tables: Table[];
  s?: Snapshot;
  meta: Catalog;
  stale: boolean;
  busy: boolean;
  origin: string;
  run: (n: number) => void;
  sort: (k: string, shift: boolean) => void;
  size: number;
  resize: (n: number) => void;
  max: boolean;
  toggle: () => void;
  exportRows: (r: Row[]) => void;
  mode: Mode;
  setMode: (m: Mode) => void;
  logical: boolean;
  setLogical: (v: boolean) => void;
};
export default function Grid({
  tables,
  s,
  meta,
  stale,
  busy,
  origin,
  run,
  sort,
  size,
  resize,
  max,
  toggle,
  exportRows,
  mode,
  setMode,
  logical,
  setLogical,
}: Props) {
  const modeGroup = useId();
  const t = useT(),
    [prefs, P] = useState(false),
    [preview, V] = useState<{ row: Row; k: string }>(),
    [modes, M] = useState<Record<string, Mode>>({});
  const q = s?.query,
    rows = s?.page.rows || [],
    keys = s ? keysOf(s) : [];
  const field = (k: string) => {
    const c = q?.columns.find((c) => key(c) === k);
    return c && q ? resolve(q, meta, c.name, c.source) : undefined;
  };
  const label = (k: string) => {
    if (logical) return k;
    const c = q?.columns.find((c) => key(c) === k);
    const source =
      c?.source && q ? links(q).find((l) => l.alias === c.source) : undefined;
    const name =
      (source && q
        ? linkLabel({ q, tables, logical, meta }, source) + " · "
        : "") + (field(k)?.label || k);
    if (!c?.fn) return name;
    if (c.fn === "group")
      return name + (c.date ? " · " + dateName(c.date, t) : "");
    return calculationName(c.fn, t) + (c.fn === "count" ? "" : " · " + name);
  };
  const table = useReactTable<Row>({
    columns: keys.map((k, i) => ({
      id: k,
      accessorFn: (r) => cell(r, k).raw,
      size:
        field(k)?.type === "Uniqueidentifier"
          ? 306
          : mode !== "formatted" &&
              ["Lookup", "Owner", "Customer"].includes(field(k)?.type || "")
            ? 365
            : mode !== "formatted" && field(k)?.type === "DateTime"
              ? 210
              : i === 0
                ? 226
                : q?.columns.find((c) => key(c) === k)?.source
                  ? 240
                  : numeric(field(k)?.type || "")
                    ? 168
                    : 166,
      minSize: 90,
    })),
    data: rows,
    autoResetPageIndex: false,
    getCoreRowModel: getCoreRowModel(),
    columnResizeMode: "onChange",
  });
  useEffect(() => {
    table.resetRowSelection();
    V(undefined);
  }, [s]);
  const selected = table.getSelectedRowModel().rows.map((r) => r.original);
  const targets = rows.map((row) => s && recordTarget(origin, s.table, q, row));
  const actions = targets.some(Boolean);
  const railWidth = actions ? 132 : 42;
  const primaryKeys = new Set(
    q?.columns.filter((c) => !c.source && c.name === s?.table.primary).map(key),
  );
  const openLabel = t("Open record", "Открыть запись");
  const modeLabels = {
    formatted: t("Formatted", "Форматированные"),
    raw: t("Raw", "Исходные"),
    both: t("Both", "Оба вида"),
  };
  const first = s ? (s.index - 1) * s.size : 0;
  const pin = (id: string) => {
    const c = table.getColumn(id)!;
    return c.getIsPinned()
      ? {
          position: "sticky" as const,
          left: railWidth + c.getStart("left"),
          zIndex: 2,
          boxShadow: "1px 0 var(--line)",
        }
      : {};
  };
  const pages = s?.page;
  const detail = preview && cell(preview.row, preview.k);
  const values = (k: string) => modes[k] || mode;
  return (
    <div className="results">
      <div className="row resultsbar">
        <Table20Regular />
        <strong>{t("Results", "Результаты")}</strong>
        {pages && (
          <small className="total">
            {pages.total !== undefined
              ? pages.total + (pages.limited ? "+" : "")
              : t("Total unknown", "Итог неизвестен")}
          </small>
        )}
        {stale && (
          <small className="warn">
            {t("Changed · run again", "Изменено · повторите поиск")}
          </small>
        )}
        <span className="spacer" />
        <div className="row result-controls">
          <label className="switch">
            <input
              type="checkbox"
              checked={logical}
              onChange={() => setLogical(!logical)}
            />
            {t("Technical", "Технический вид")}
          </label>
          <div
            className="value-modes"
            role="radiogroup"
            aria-label={t("Values", "Отображение значений")}
          >
            {(["formatted", "raw", "both"] as const).map((value) => (
              <label key={value}>
                <input
                  className="visually-hidden"
                  type="radio"
                  name={modeGroup}
                  value={value}
                  checked={mode === value}
                  onChange={() => setMode(value)}
                />
                {modeLabels[value]}
              </label>
            ))}
          </div>
          <button
            title={t("Display columns", "Показать столбцы")}
            disabled={!keys.length}
            onClick={() => P(true)}
          >
            <TableSettings20Regular />
          </button>
          <button
            disabled={!rows.length || busy}
            onClick={() => exportRows(selected)}
          >
            <ArrowDownload20Regular />
            {t("Export", "Экспорт")}
          </button>
          <button
            title={t("Maximize / restore", "Развернуть / свернуть")}
            onClick={toggle}
          >
            {max ? <ArrowMinimize16Regular /> : <ArrowMaximize16Regular />}
          </button>
        </div>
      </div>
      <div className="scroll" key={s?.index || 0}>
        {!rows.length ? (
          <div className="empty">
            <Table20Regular />
            <strong>
              {busy
                ? t("Loading…", "Загрузка…")
                : s
                  ? t("No matching records", "Записей не найдено")
                  : t("Ready to search", "Всё готово к поиску")}
            </strong>
            <span>
              {s
                ? t(
                    "Try changing your filters.",
                    "Попробуйте изменить условия.",
                  )
                : t(
                    "Choose columns and filters, then run your query.",
                    "Выберите столбцы и условия, затем запустите поиск.",
                  )}
            </span>
          </div>
        ) : (
          <table style={{ width: table.getTotalSize() + railWidth }}>
            <thead>
              <tr>
                <th style={{ width: railWidth }}>
                  <div className="record-tools">
                    <input
                      aria-label={t("Select all", "Выбрать все")}
                      type="checkbox"
                      checked={table.getIsAllRowsSelected()}
                      onChange={table.getToggleAllRowsSelectedHandler()}
                    />
                    {actions && <span>{t("Record", "Запись")}</span>}
                  </div>
                </th>
                {table.getHeaderGroups()[0]?.headers.map((h) => {
                  const k = h.column.id,
                    fieldName = q?.columns.find((c) => key(c) === k)?.name ?? k,
                    i = q?.orders.findIndex((o) => o.key === k) ?? -1;
                  return (
                    <th
                      className={numeric(field(k)?.type || "") ? "number" : ""}
                      key={k}
                      style={{
                        width: h.column.getIsLastColumn()
                          ? undefined
                          : h.getSize(),
                        ...pin(k),
                      }}
                    >
                      <div className="row header-content">
                        <button
                          className="sort-field"
                          title={k + " · Shift + click"}
                          disabled={!q || stale}
                          onClick={(e) => sort(k, e.shiftKey)}
                        >
                          <span>{label(k)}</span>
                          {i >= 0 &&
                            (q!.orders[i].desc ? (
                              <ArrowDown16Regular />
                            ) : (
                              <ArrowUp16Regular />
                            ))}
                          {i >= 0 && q!.orders.length > 1 && i + 1}
                        </button>
                        <CopyButton
                          text={fieldName}
                          label={
                            (q
                              ? t("Copy field name", "Скопировать имя поля")
                              : t(
                                  "Copy result key",
                                  "Скопировать ключ результата",
                                )) +
                            " · " +
                            fieldName
                          }
                        />
                      </div>
                      <div
                        role="separator"
                        tabIndex={0}
                        aria-label={"Resize " + k}
                        className="resize"
                        onMouseDown={h.getResizeHandler()}
                        onKeyDown={(e) => {
                          if (["ArrowRight", "ArrowLeft"].includes(e.key))
                            table.setColumnSizing((old) => ({
                              ...old,
                              [k]:
                                h.getSize() +
                                (e.key === "ArrowRight" ? 16 : -16),
                            }));
                        }}
                      />
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {table.getRowModel().rows.map((r) => {
                const record = targets[r.index];
                return (
                  <tr
                    key={r.id}
                    className={r.getIsSelected() ? "selected" : ""}
                  >
                    <td>
                      <div className="record-tools">
                        <input
                          type="checkbox"
                          aria-label={
                            t("Select row ", "Выбрать строку ") +
                            (first + r.index + 1)
                          }
                          checked={r.getIsSelected()}
                          onChange={r.getToggleSelectedHandler()}
                        />
                        {record && (
                          <>
                            <CopyButton
                              key={record.id}
                              label={t("Copy GUID", "Скопировать GUID")}
                              text={record.id}
                            />
                            <CopyButton
                              key={record.href}
                              label={t(
                                "Copy record link",
                                "Скопировать ссылку на запись",
                              )}
                              text={record.href}
                              icon={<Link16Regular />}
                            />
                            <a
                              aria-label={openLabel}
                              title={openLabel}
                              href={record.href}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Open16Regular />
                            </a>
                          </>
                        )}
                      </div>
                    </td>
                    {r.getVisibleCells().map((c) => {
                      const k = c.column.id,
                        v = cell(r.original, k),
                        display = values(k),
                        raw = display === "raw",
                        type = field(k)?.type || "";
                      const text = raw ? v.detail : v.text;
                      const content = (
                        <>
                          <span>{text || "—"}</span>
                          {display === "both" && v.text !== v.detail && (
                            <small className="mono">{v.detail}</small>
                          )}
                        </>
                      );
                      const className =
                        "cell " +
                        (raw || guid.test(text) ? "mono " : "") +
                        (!raw && type === "State" && v.raw === 0
                          ? "active"
                          : "");
                      return (
                        <td
                          key={k}
                          style={pin(k)}
                          className={numeric(type) ? "number" : ""}
                        >
                          <div className="row">
                            {record && primaryKeys.has(k) ? (
                              <a
                                className={className}
                                title={openLabel + " · " + (text || record.id)}
                                href={record.href}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {text ? content : <span>{openLabel}</span>}
                              </a>
                            ) : (
                              <button
                                className={className}
                                title={[...new Set([v.text, v.detail])]
                                  .filter(Boolean)
                                  .join("\n")}
                                onClick={() => V({ row: r.original, k })}
                              >
                                {content}
                              </button>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <footer className="row">
        <small>
          {pages && rows.length
            ? first +
              1 +
              "–" +
              (first + rows.length) +
              (pages.total !== undefined
                ? t(" of ", " из ") + pages.total + (pages.limited ? "+" : "")
                : "")
            : ""}
        </small>
        {selected.length > 0 && (
          <small className="selection-count" role="status">
            {t("Selected", "Выбрано")} · {selected.length}
          </small>
        )}
        <span className="spacer" />
        <small>{t("Rows per page", "Строк на странице")}</small>
        <select
          aria-label="Page size"
          value={size}
          onChange={(e) => resize(+e.target.value)}
        >
          {[10, 25, 50, 100, 250].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <button
          aria-label="Previous"
          disabled={!s || s.index < 2 || stale || busy}
          onClick={() => run(s!.index - 1)}
        >
          <ChevronLeft16Regular />
        </button>
        {s?.index || 1}
        <button
          aria-label="Next"
          disabled={!pages?.more || stale || busy}
          onClick={() => run(s!.index + 1)}
        >
          <ChevronRight16Regular />
        </button>
      </footer>
      {prefs && (
        <Dialog
          title={t("Display columns", "Показать столбцы")}
          close={() => P(false)}
        >
          <label>
            <input
              type="checkbox"
              checked={logical}
              onChange={() => setLogical(!logical)}
            />
            {t("Logical names", "Логические имена")}
          </label>
          {table.getAllLeafColumns().map((c) => (
            <div key={c.id} className="row">
              <label>
                <input
                  type="checkbox"
                  checked={c.getIsVisible()}
                  onChange={c.getToggleVisibilityHandler()}
                />
                {label(c.id)}
              </label>
              <span className="spacer" />
              <button
                aria-label="Pin"
                className={c.getIsPinned() ? "hot" : ""}
                onClick={() => c.pin(c.getIsPinned() ? false : "left")}
              >
                <Pin16Regular />
              </button>
              <select
                aria-label={c.id}
                value={modes[c.id] || ""}
                onChange={(e) =>
                  M({ ...modes, [c.id]: e.target.value as Mode })
                }
              >
                <option value="">—</option>
                <option value="raw">{t("Raw", "Исходные")}</option>
                <option value="formatted">
                  {t("Formatted", "Форматированные")}
                </option>
                <option value="both">{t("Both", "Оба вида")}</option>
              </select>
            </div>
          ))}
        </Dialog>
      )}
      {preview && detail && (
        <Dialog title={label(preview.k)} close={() => V(undefined)}>
          {[...new Set([detail.text, detail.detail, String(detail.raw ?? "")])]
            .filter(Boolean)
            .map((x) => (
              <div key={x} className="row">
                <code>{x}</code>
                <span className="spacer" />
                <CopyButton
                  text={x}
                  label={t("Copy value", "Скопировать значение")}
                />
              </div>
            ))}
        </Dialog>
      )}
    </div>
  );
}
