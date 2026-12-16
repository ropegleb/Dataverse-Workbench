import { useEffect, useState } from "react";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import {
  ArrowDownload20Regular,
  ArrowUp16Regular,
  ArrowDown16Regular,
  ChevronLeft16Regular,
  ChevronRight16Regular,
  Copy16Regular,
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
import { Dialog, useT } from "../ui";
import { key, resolve, type Query, type Catalog } from "./query";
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
  const label = (k: string) =>
    logical || q?.aggregate ? k : field(k)?.label || k;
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
  const url = (r: Row) =>
    s &&
    q &&
    !q.aggregate &&
    (!q.distinct ||
      q.columns.some((c) => c.name === s.table.key && !c.source && !c.alias)) &&
    !q.columns.some((c) => c.alias === s.table.key) &&
    guid.test(String(r[s.table.key]))
      ? origin +
        "/main.aspx?pagetype=entityrecord&etn=" +
        s.table.name +
        "&id=" +
        r[s.table.key]
      : "";
  const first = s ? (s.index - 1) * s.size : 0;
  const pin = (id: string) => {
    const c = table.getColumn(id)!;
    return c.getIsPinned()
      ? {
          position: "sticky" as const,
          left: 42 + c.getStart("left"),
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
        {selected.length > 0 && (
          <button
            disabled={!selected.every(url)}
            onClick={() =>
              copy(selected.map((r) => r[s!.table.key]).join("\n"))
            }
          >
            <Copy16Regular />
            IDs ({selected.length})
          </button>
        )}
        <span className="spacer" />
        <label className="switch">
          <input
            type="checkbox"
            checked={logical}
            onChange={() => {
              setLogical(!logical);
              setMode(logical ? "formatted" : "both");
            }}
          />
          {t("Technical", "Технический вид")}
        </label>
        <select
          aria-label="Values"
          value={mode}
          onChange={(e) => setMode(e.target.value as Mode)}
        >
          <option value="formatted">{t("Formatted", "Форматированные")}</option>
          <option value="raw">{t("Raw", "Исходные")}</option>
          <option value="both">{t("Both", "Оба вида")}</option>
        </select>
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
          <table style={{ width: table.getTotalSize() + 42 }}>
            <thead>
              <tr>
                <th style={{ width: 42 }}>
                  <input
                    aria-label="Select all"
                    type="checkbox"
                    checked={table.getIsAllRowsSelected()}
                    onChange={table.getToggleAllRowsSelectedHandler()}
                  />
                </th>
                {table.getHeaderGroups()[0]?.headers.map((h) => {
                  const k = h.column.id,
                    i = q?.orders.findIndex((o) => o.key === k) ?? -1;
                  return (
                    <th
                      className={numeric(field(k)?.type || "") ? "number" : ""}
                      key={k}
                      style={{ width: h.getSize(), ...pin(k) }}
                    >
                      <button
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
              {table.getRowModel().rows.map((r) => (
                <tr key={r.id} className={r.getIsSelected() ? "selected" : ""}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={"Select " + r.id}
                      checked={r.getIsSelected()}
                      onChange={r.getToggleSelectedHandler()}
                    />
                  </td>
                  {r.getVisibleCells().map((c, i) => {
                    const k = c.column.id,
                      v = cell(r.original, k),
                      display = values(k),
                      raw = display === "raw",
                      type = field(k)?.type || "",
                      href = url(r.original);
                    const text = raw ? v.detail : v.text;
                    return (
                      <td
                        key={k}
                        style={pin(k)}
                        className={numeric(type) ? "number" : ""}
                      >
                        <div className="row">
                          {i === 0 && href && (
                            <a
                              aria-label={t("Open record", "Открыть запись")}
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <Open16Regular />
                            </a>
                          )}
                          <button
                            className={
                              "cell " +
                              (raw || guid.test(text) ? "mono " : "") +
                              (!raw && type === "State" && v.raw === 0
                                ? "active"
                                : "")
                            }
                            title={[v.text, v.detail].join("\n")}
                            onClick={() => V({ row: r.original, k })}
                          >
                            <span>{text || "—"}</span>
                            {display === "both" && v.text !== v.detail && (
                              <small className="mono">{v.detail}</small>
                            )}
                          </button>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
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
          {[
            ...new Set([
              detail.text,
              detail.detail,
              String(detail.raw ?? ""),
              url(preview.row),
            ]),
          ]
            .filter(Boolean)
            .map((x) => (
              <div key={x} className="row">
                <code>{x}</code>
                <span className="spacer" />
                <button title={t("Copy", "Копировать")} onClick={() => copy(x)}>
                  <Copy16Regular />
                </button>
              </div>
            ))}
        </Dialog>
      )}
    </div>
  );
}
