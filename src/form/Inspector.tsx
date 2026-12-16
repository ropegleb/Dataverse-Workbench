import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowClockwise20Regular,
  ArrowMaximize20Regular,
  Checkmark16Regular,
  Copy16Regular,
  Dismiss20Regular,
  Link20Regular,
  Open16Regular,
  Search16Regular,
  Table20Regular,
  List20Regular,
} from "@fluentui/react-icons";
import type { ToolProps } from "../registry";
import type { Field, Table, Row } from "../types";
import { properties, selected, rawValue } from "./inspection";
import { recordUrl } from "./context";

type Result = { table: Table; fields: Field[]; row: Row };
type Translate = (en: string, ru: string) => string;
function Copy({
  value,
  label,
  children,
}: {
  value: string;
  label: string;
  children?: ReactNode;
}) {
  const [feedback, set] = useState("");
  useEffect(() => {
    if (feedback) {
      const timer = setTimeout(() => set(""), 1400);
      return () => clearTimeout(timer);
    }
  }, [feedback]);
  return (
    <button
      className="dv-copy"
      aria-label={label}
      title={label}
      data-state={feedback}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          set("done");
        } catch {
          set("failed");
        }
      }}
    >
      {feedback === "done" ? (
        <Checkmark16Regular />
      ) : feedback === "failed" ? (
        "!"
      ) : (
        children || <Copy16Regular />
      )}
    </button>
  );
}
function Choices({
  fields,
  row,
  t,
}: {
  fields: Field[];
  row: Row;
  t: Translate;
}) {
  const [active, select] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLElement>(null);
  function jump(i: number) {
    const node = list.current?.children[i];
    if (node && list.current)
      list.current.scrollTop = (node as HTMLElement).offsetTop;
    select(i);
  }
  function track() {
    const el = list.current!;
    let index = 0;
    while (
      el.children[index + 1] &&
      (el.children[index + 1] as HTMLElement).offsetTop <= el.scrollTop + 5
    )
      index++;
    if (index !== active) {
      select(index);
      menu.current?.children[index]?.scrollIntoView({ block: "nearest" });
    }
  }
  return (
    <div className="dv-choices">
      <nav ref={menu} aria-label={t("Jump to field", "Перейти к полю")}>
        {fields.map((f, i) => (
          <button
            key={f.name}
            onClick={() => jump(i)}
            aria-current={i === active}
          >
            <span>{f.name}</span>
            <small>{f.options!.length}</small>
          </button>
        ))}
      </nav>
      <div className="dv-choice-list" ref={list} onScroll={track}>
        {fields.map((f) => {
          const codes = selected(rawValue(row, f.name));
          return (
            <section key={f.name}>
              <div className="dv-group-head">
                <b>{f.name}</b>
                <Copy
                  value={f.name}
                  label={t("Copy logical name", "Скопировать логическое имя")}
                />
                <span>{f.label}</span>
              </div>
              <div role="table" aria-label={f.name}>
                <div className="dv-pair dv-columns" role="row">
                  <div role="columnheader">{t("Option", "Вариант")}</div>
                  <div role="columnheader">{t("Value", "Код")}</div>
                </div>
                {f.options!.map(([code, label]) => (
                  <div
                    className="dv-pair option-item"
                    role="row"
                    key={code}
                    data-selected={codes.has(code)}
                  >
                    <div role="cell">
                      {codes.has(code) && (
                        <Checkmark16Regular
                          aria-label={t("Selected", "Выбрано")}
                        />
                      )}
                      <span>{label}</span>
                      <Copy
                        value={label}
                        label={t("Copy label", "Скопировать подпись")}
                      />
                    </div>
                    <div role="cell">
                      <code>{code}</code>
                      <Copy
                        value={code}
                        label={t("Copy code", "Скопировать код")}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export default function Inspector({
  client,
  lang,
  toolId,
  close,
}: ToolProps & { close?: () => void }) {
  const ref = client.env.record!;
  const t: Translate = (en, ru) => (lang === "ru" ? ru : en);
  const [mode, switchTool] = useState(toolId),
    options = (close ? mode : toolId) === "options";
  const [result, set] = useState<Result>(),
    [error, fail] = useState(false),
    [version, reload] = useState(0);
  const [query, search] = useState(""),
    [filled, filter] = useState(false),
    [detachError, showError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    set(undefined);
    fail(false);
    const abort = new AbortController();
    const { signal } = abort;
    const disconnect = () => {
      if (signal.aborted) return;
      abort.abort();
      set(undefined);
      fail(true);
    };
    const removed = (tab: number) => {
      if (tab === client.env.tab) disconnect();
    };
    const check = () => {
      if (!document.hidden && !signal.aborted)
        client.verify().catch(disconnect);
    };
    const navigate = (tab: number, info: chrome.tabs.OnUpdatedInfo) => {
      if (tab === client.env.tab && (info.url || info.status === "complete"))
        client.verify().catch(disconnect);
    };
    if (!close) {
      chrome.tabs.onRemoved.addListener(removed);
      chrome.tabs.onUpdated.addListener(navigate);
    }
    document.addEventListener("visibilitychange", check);
    async function load() {
      const [tables, meta] = await Promise.all([
        client.tables(lang),
        client.meta(ref.name, lang),
      ]);
      const table = tables.find((t) => t.name === ref.name);
      if (!table) throw Error();
      signal.throwIfAborted();
      const row = ref.id ? await client.record!(table, ref.id, signal) : {};
      signal.throwIfAborted();
      await client.verify();
      if (!signal.aborted) set({ table, fields: meta.fields, row });
    }
    load().catch(disconnect);
    return () => {
      abort.abort();
      if (!close) {
        chrome.tabs.onRemoved.removeListener(removed);
        chrome.tabs.onUpdated.removeListener(navigate);
      }
      document.removeEventListener("visibilitychange", check);
    };
  }, [client, ref, lang, version, close]);
  useEffect(() => {
    search("");
    filter(false);
    input.current?.focus();
  }, [options]);
  const needle = query.trim().toLowerCase();
  const fields = useMemo(
    () => (result ? properties(result.fields, result.row) : []),
    [result],
  );
  const choices = useMemo(
    () =>
      result?.fields
        .filter((f) => f.options?.length)
        .sort((a, b) => a.name.localeCompare(b.name)) || [],
    [result],
  );
  const hits = options
    ? []
    : fields.filter(
        (p) =>
          (!filled || (p.value != null && p.value !== "")) &&
          (!needle ||
            [p.key, p.field?.label, p.field?.type, p.field?.name, p.value]
              .join(" ")
              .toLowerCase()
              .includes(needle)),
      );
  const groups = options
    ? choices.filter(
        (f) =>
          (!filled || selected(rawValue(result!.row, f.name)).size) &&
          (!needle ||
            [f.label, f.name, f.type, ...f.options!.flat()]
              .join(" ")
              .toLowerCase()
              .includes(needle)),
      )
    : [];
  const primary = result && rawValue(result.row, result.table.primary);
  const title = options ? "Option Sets" : t("All Fields", "Все поля");
  const origin = client.env.origin;
  async function detach() {
    const ok = await chrome.runtime
      .sendMessage({
        op: "detach",
        tool: mode,
        record: ref,
        org: client.env.org,
        user: client.env.user,
      })
      .catch(() => false);
    if (ok) close?.();
    else showError(true);
  }
  return (
    <div className={"dv-inspect" + (close ? " dv-overlay" : "")}>
      {close && (
        <div className="dv-bar">
          {ref.id && (
            <button
              aria-pressed={!options}
              onClick={() => switchTool("fields")}
            >
              <Table20Regular />
              {t("All Fields", "Все поля")}
            </button>
          )}
          <button aria-pressed={options} onClick={() => switchTool("options")}>
            <List20Regular />
            Option Sets
          </button>
          <span className="dv-spacer" />
          <button
            className="dv-detach"
            onClick={detach}
            title={t("Open in new tab", "Открыть в новой вкладке")}
          >
            <ArrowMaximize20Regular />
            <span>{t("New tab", "В новой вкладке")}</span>
          </button>
          <button
            className="dv-close"
            aria-label={t("Close", "Закрыть")}
            onClick={close}
          >
            <Dismiss20Regular />
          </button>
        </div>
      )}
      {detachError && (
        <div role="alert">
          {t(
            "Cannot open this record in a new tab.",
            "Не удалось открыть запись в новой вкладке.",
          )}
        </div>
      )}
      <div className="dv-head">
        <div className="dv-info">
          <b>{result?.table.label || ref.name}</b>
          {primary != null && (
            <strong title={String(primary)}>{String(primary)}</strong>
          )}
          {ref.id && (
            <>
              <code>{ref.id}</code>
              <Copy value={ref.id} label={t("Copy ID", "Скопировать ID")} />
              <Copy
                value={recordUrl(origin, ref)}
                label={t("Copy URL", "Скопировать URL")}
              >
                <Link20Regular />
              </Copy>
            </>
          )}
          <span className="dv-spacer" />
          {client.env.acting && close && (
            <b className="dv-actor">{client.env.acting.name}</b>
          )}
          <span>
            {ref.id
              ? t("Saved values", "Сохранённые значения")
              : t("Table metadata", "Метаданные таблицы")}
          </span>
          <button
            className="dv-refresh"
            title={t("Refresh", "Обновить")}
            aria-label={t("Refresh", "Обновить")}
            onClick={() => {
              client.clear();
              reload((v) => v + 1);
            }}
          >
            <ArrowClockwise20Regular />
          </button>
        </div>
        <div className="dv-search">
          <div>
            <Search16Regular />
            <input
              ref={input}
              type="search"
              placeholder={
                options
                  ? t(
                      "Find a field, option or code",
                      "Найти поле, вариант или код",
                    )
                  : t("Find a field or value", "Найти поле или значение")
              }
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          {ref.id && (
            <label>
              <input
                type="checkbox"
                checked={filled}
                onChange={(e) => filter(e.target.checked)}
              />
              {t("Hide empty", "Скрыть пустые")}
            </label>
          )}
          {result && (
            <span>
              {options ? groups.length : hits.length} {t("of", "из")}{" "}
              {options ? choices.length : fields.length}
            </span>
          )}
        </div>
      </div>
      {!result ? (
        error ? (
          <p role="alert">
            {t(
              "Cannot load this record. Check your access and refresh.",
              "Не удалось загрузить запись. Проверьте доступ и нажмите «Обновить».",
            )}
          </p>
        ) : (
          <progress />
        )
      ) : !(options ? groups.length : hits.length) ? (
        <p>{t("No matching fields", "Подходящих полей нет")}</p>
      ) : options ? (
        <Choices key={query + filled} fields={groups} row={result.row} t={t} />
      ) : (
        <div
          className="dv-fields"
          key={query + filled}
          role="table"
          aria-label={title}
        >
          <div className="dv-pair dv-columns" role="row">
            <div role="columnheader">{t("Field name", "Имя поля")}</div>
            <div role="columnheader">{t("Field value", "Значение")}</div>
          </div>
          {hits.map((p) => (
            <div key={p.key} className="dv-pair dv-property" role="row">
              <div
                role="cell"
                title={p.field && p.field.label + " · " + p.field.type}
              >
                <span>{p.key}</span>
                <Copy
                  value={p.key}
                  label={t("Copy field name", "Скопировать имя поля")}
                />
                {p.field && p.key === "_" + p.field.name + "_value" && (
                  <Copy
                    value={p.field.name}
                    label={
                      t("Copy logical name", "Скопировать логическое имя") +
                      " · " +
                      p.field.name
                    }
                  >
                    <span>{p.field.name}</span>
                  </Copy>
                )}
              </div>
              <div role="cell">
                {p.value == null ? (
                  <code className="dv-null">[NULL]</code>
                ) : (
                  <>
                    <code>{p.value}</code>
                    <Copy
                      value={p.value}
                      label={t("Copy value", "Скопировать значение")}
                    />
                  </>
                )}
                {p.lookup && (
                  <a
                    href={recordUrl(origin, { ...p.lookup, app: ref.app })}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Open16Regular />
                    {t("Open record", "Открыть запись")}
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
