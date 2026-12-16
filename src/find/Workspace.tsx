import { useEffect, useRef, useState } from "react";
import Prism from "prismjs";
import {
  Add20Regular,
  Dismiss16Regular,
  Play16Filled,
  Save20Regular,
  MoreHorizontal20Regular,
  Table20Regular,
  TableColumnAdd20Regular,
  Filter20Regular,
  Code20Regular,
  ChevronUp16Regular,
  ChevronDown16Regular,
  FolderOpen20Regular,
  History20Regular,
  Copy16Regular,
  ArrowDownload20Regular,
  DocumentSearch20Regular,
} from "@fluentui/react-icons";
import { connect } from "../bridge";
import type { ToolProps } from "../registry";
import { Dialog, Menu, Picker, useT } from "../ui";
import { scope, type Table, type Mode, type Row, type View } from "../types";
import { Builder, Columns } from "./Builder";
import {
  compile,
  fresh,
  key,
  links,
  odata,
  paged,
  parse,
  validate,
  type Catalog,
  type Query,
} from "./query";
import Grid, { copy, keysOf, type Snapshot } from "./Grid";
import { download } from "./export";
type Doc = View & { id: string; dirty: boolean };
const uid = () => crypto.randomUUID();
function read<T>(k: string, initial: T): T {
  try {
    return JSON.parse(localStorage.getItem(k) || "null") ?? initial;
  } catch {
    return initial;
  }
}
export default function Workspace({ client, lang }: ToolProps) {
  const t = useT(),
    base = scope(client.env);
  const [tables, T] = useState<Table[]>([]),
    [refresh, R] = useState(0),
    [error, E] = useState(""),
    [docs, D] = useState<Doc[]>([]),
    [selected, S] = useState(""),
    [panel, P] = useState("");
  const [disconnected, disconnect] = useState(false);
  useEffect(() => {
    if (import.meta.env.DEV) return;
    const closed = (id: number) => {
      if (id === client.env.tab) disconnect(true);
    };
    const moved = (id: number, change: chrome.tabs.OnUpdatedInfo) => {
      if (id === client.env.tab && change.status === "complete")
        client.verify().catch(() => disconnect(true));
    };
    chrome.tabs.onRemoved.addListener(closed);
    chrome.tabs.onUpdated.addListener(moved);
    return () => {
      chrome.tabs.onRemoved.removeListener(closed);
      chrome.tabs.onUpdated.removeListener(moved);
    };
  }, [client]);
  const [saved, F] = useState(() => read<Doc[]>(base + "saved", [])),
    [history, H] = useState(() => read<Doc[]>(base + "history", [])),
    [enabled, A] = useState(() => read(base + "enabled", false));
  function write(k: string, v: unknown) {
    try {
      localStorage.setItem(base + k, JSON.stringify(v));
      return true;
    } catch {
      alert(t("Local storage full", "Не хватает места"));
      return false;
    }
  }
  function update(d: Doc) {
    D((old) => old.map((o) => (o.id === d.id ? d : o)));
  }
  function open(doc?: View) {
    const d = {
      name: doc?.name || t("New query", "Новый запрос"),
      xml: doc?.xml || "",
      id: uid(),
      dirty: false,
    };
    D((old) => [...old, d]);
    S(d.id);
    P("");
  }
  function close(d: Doc) {
    if (
      d.dirty &&
      !confirm(
        t("Discard unsaved changes?", "Отменить несохранённые изменения?"),
      )
    )
      return;
    const rest = docs.filter((o) => o !== d);
    D(rest);
    if (d.id === selected) S(rest[0]?.id || "");
    if (!rest.length) open();
  }
  function rename(d: Doc) {
    const name = prompt(t("Query name", "Название запроса"), d.name)?.trim();
    if (name) update({ ...d, name, dirty: true });
  }
  function save(d: Doc) {
    const name = prompt(
      t(
        "Saved locally for this account. Filters can contain sensitive data. Query name",
        "Локально для этой учётной записи. Фильтры могут содержать конфиденциальные данные. Название",
      ),
      d.name,
    )?.trim();
    if (
      !name ||
      (saved.some((s) => s.name === name) &&
        !confirm(t("Overwrite saved query?", "Заменить сохранённый запрос?")))
    )
      return;
    const item = { ...d, name, dirty: false },
      next = [item, ...saved.filter((x) => x.name !== name)];
    if (write("saved", next)) {
      F(next);
      update(item);
    }
  }
  function log(d: Doc) {
    if (!read(base + "enabled", false)) return;
    const next = [
      { ...d, id: uid() },
      ...read<Doc[]>(base + "history", []).filter((x) => x.xml !== d.xml),
    ].slice(0, 30);
    if (write("history", next)) H(next);
  }
  useEffect(() => {
    let live = true;
    client
      .tables(lang)
      .then(async (list) => {
        if (!live) return;
        if (!list.length) throw Error("No tables");
        T(list);
        E("");
        if (!docs.length) {
          if (import.meta.env.DEV) {
            const demo = await import("../fixtures");
            if (live)
              open({ name: "Recent accounts", xml: compile(demo.example) });
          } else open();
        }
      })
      .catch((e) => {
        if (live) E(e.message);
      });
    return () => {
      live = false;
    };
  }, [lang, refresh]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (docs.some((d) => d.dirty)) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [docs]);
  const reload = () => {
    client.clear();
    R(refresh + 1);
  };
  if (error && !tables.length)
    return (
      <div className="welcome">
        {error}
        <button onClick={reload}>{t("Reconnect", "Подключиться снова")}</button>
      </div>
    );
  if (!tables.length) return <progress />;
  return (
    <>
      <div className="tabs row">
        <div className="tabstrip row">
          {docs.map((d) => (
            <div
              key={d.id}
              className={"row tab " + (selected === d.id ? "current" : "")}
            >
              <button onClick={() => S(d.id)} onDoubleClick={() => rename(d)}>
                <DocumentSearch20Regular />
                <span>
                  {d.name}
                  {d.dirty ? " •" : ""}
                </span>
              </button>
              <button aria-label="Close query" onClick={() => close(d)}>
                <Dismiss16Regular />
              </button>
            </div>
          ))}
          <button title={t("New query", "Новый запрос")} onClick={() => open()}>
            <Add20Regular />
          </button>
        </div>
        <span className="spacer" />
        <button onClick={() => P("saved")}>
          <FolderOpen20Regular />
          {t("Saved", "Сохранённые")}
        </button>
        <button onClick={() => P("history")}>
          <History20Regular />
          {t("History", "История")}
        </button>
      </div>
      {disconnected && (
        <div className="error row" role="alert">
          {t(
            "Source disconnected. Reopen the same account and click the extension, then reconnect.",
            "Соединение потеряно. Откройте ту же учётную запись и нажмите значок расширения, затем подключитесь снова.",
          )}
          <button
            onClick={async () => {
              const candidates = Object.values(
                await chrome.storage.session.get(null),
              ).reverse();
              for (const value of candidates) {
                const e = value as typeof client.env;
                if (!e || scope(e) !== base) continue;
                try {
                  await connect(e).verify();
                  client.env.tab = e.tab;
                  await chrome.storage.session.set({
                    [location.hash.slice(1)]: e,
                  });
                  disconnect(false);
                  reload();
                  return;
                } catch {
                  continue;
                }
              }
              alert(
                t("No matching authenticated tab", "Нет подходящей вкладки"),
              );
            }}
          >
            {t("Reconnect", "Переподключить")}
          </button>
        </div>
      )}
      {error && (
        <div className="error">
          {error}
          <button onClick={reload}>{t("Retry", "Повторить")}</button>
        </div>
      )}
      {docs.map((d) => (
        <Editor
          key={d.id}
          {...{
            d,
            client,
            lang,
            tables,
            reload,
            refresh,
            update,
            save,
            rename,
            open,
            log,
          }}
          blocked={disconnected}
          stop={() => disconnect(true)}
          active={selected === d.id}
        />
      ))}
      {panel && (
        <Dialog
          title={
            panel === "saved"
              ? t("Saved queries", "Сохранённые запросы")
              : t("Query history", "История запросов")
          }
          close={() => P("")}
        >
          <p>
            {t(
              "Filters may be sensitive. Stored only in this browser profile for this organization and user.",
              "Фильтры могут содержать личные данные. Хранятся в профиле браузера для этой организации и пользователя.",
            )}
          </p>
          {panel === "history" && (
            <label>
              <input
                type="checkbox"
                checked={enabled}
                onChange={() => {
                  if (write("enabled", !enabled)) A(!enabled);
                }}
              />
              {t(
                "Remember the last 30 searches",
                "Запоминать 30 последних запросов",
              )}
            </label>
          )}
          {(panel === "saved" ? saved : history).map((item, i) => (
            <div className="row" key={i}>
              <button onClick={() => open(item)}>{item.name}</button>
              <span className="spacer" />
              <button
                onClick={() => {
                  const next = (panel === "saved" ? saved : history).filter(
                    (x) => x !== item,
                  );
                  if (write(panel, next)) (panel === "saved" ? F : H)(next);
                }}
              >
                {t("Delete", "Удалить")}
              </button>
            </div>
          ))}
          <button
            onClick={() => {
              if (
                confirm(t("Clear this list?", "Очистить список?")) &&
                write(panel, [])
              )
                (panel === "saved" ? F : H)([]);
            }}
          >
            {t("Clear list", "Очистить список")}
          </button>
        </Dialog>
      )}
    </>
  );
}
type Props = ToolProps & {
  d: Doc;
  blocked: boolean;
  stop: () => void;
  active: boolean;
  tables: Table[];
  refresh: number;
  reload: () => void;
  update: (d: Doc) => void;
  save: (d: Doc) => void;
  rename: (d: Doc) => void;
  open: (d: Doc) => void;
  log: (d: Doc) => void;
};
function inspect(xml: string) {
  try {
    return { ...parse(xml), error: "" };
  } catch (e) {
    return { name: "", error: (e as Error).message, q: undefined, reason: "" };
  }
}
function Editor({
  blocked,
  stop,
  client,
  lang,
  d,
  tables,
  active,
  update,
  save,
  rename,
  open,
  reload,
  refresh,
  log,
}: Props) {
  const t = useT();
  const [model, Q] = useState<Query | undefined>(() => inspect(d.xml).q),
    [meta, M] = useState<Catalog>({}),
    [views, W] = useState<View[]>([]),
    [view, V] = useState("");
  const [xml, X] = useState(!!d.xml && !model),
    [panel, P] = useState(""),
    [err, E] = useState(""),
    [size, Z] = useState(25),
    [snapshot, B] = useState<Snapshot>(),
    [busy, Y] = useState(false);
  const [max, H] = useState(false),
    [height, J] = useState(231),
    [mode, U] = useState<Mode>("formatted"),
    [logical, L] = useState(false);
  const [selected, select] = useState<Row[]>([]),
    [format, F] = useState("xlsx"),
    [range, G] = useState("page"),
    [exportMode, A] = useState<Mode>("formatted"),
    [progress, I] = useState(0),
    [partial, partialSet] = useState("");
  const request = useRef<AbortController | null>(null),
    cookies = useRef<string[]>([]),
    code = useRef<HTMLPreElement>(null),
    started = useRef(false);
  const parsed = inspect(d.xml),
    q = model && structuredClone(model),
    table = tables.find((x) => x.name === (parsed.name || q?.name));
  const stale =
    !!snapshot && (snapshot.xml !== d.xml || size !== snapshot.size);
  const names = [
    ...new Set(
      [table?.name, ...(q ? links(q).map((l) => l.name) : [])].filter(Boolean),
    ),
  ].join(",");
  function cancel() {
    request.current?.abort();
    request.current = null;
    Y(false);
  }
  function edit(text: string, next?: Query) {
    if (view && text !== views[Number(view)]?.xml) V("");
    cancel();
    E("");
    cookies.current = [];
    update({ ...d, xml: text, dirty: true });
    if (next) Q(next);
  }
  function load(text: string) {
    const info = inspect(text);
    edit(text, info.q);
    X(!info.q);
    H(false);
  }
  useEffect(() => {
    let live = true;
    W([]);
    if (table)
      client
        .views(table.name)
        .then((v) => {
          if (live) W(v);
        })
        .catch((e) => {
          if (live) E(e.message);
        });
    return () => {
      live = false;
    };
  }, [table?.name, refresh]);
  useEffect(() => {
    let live = true;
    if (names)
      Promise.all(
        names
          .split(",")
          .map(async (n) => [n, await client.meta(n, lang)] as const),
      )
        .then((pairs) => {
          if (live) M(Object.fromEntries(pairs));
        })
        .catch((e) => {
          if (live) E(e.message);
        });
    return () => {
      live = false;
    };
  }, [names, lang, refresh]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (blocked) {
      cancel();
      B(undefined);
      select([]);
      P("");
    }
  }, [blocked]);
  useEffect(() => {
    if (import.meta.env.DEV && table && meta[table.name] && !started.current) {
      started.current = true;
      void run();
    }
  }, [meta]);
  async function run(index = 1, override?: Query) {
    if (blocked) return;
    const text = override ? compile(override) : d.xml;
    const info = inspect(text);
    if (!xml && q && !q.columns.length) {
      E("Columns");
      return;
    }
    if (!table || info.error) {
      E(info.error || "Table");
      return;
    }
    cancel();
    const controller = new AbortController();
    request.current = controller;
    Y(true);
    E("");
    try {
      if (info.q) validate(override || model || info.q, meta);
      if (index === 1) cookies.current = [];
      const fixed =
        /^\s*<fetch\b[^>]*\s(?:top|page|count|paging-cookie)\s*=/.test(text);
      const result = await client.read(
        table,
        paged(text, table, index, size, cookies.current[index - 1]),
        controller.signal,
      );
      controller.signal.throwIfAborted();
      if (fixed) result.more = false;
      else if (
        !result.more &&
        result.rows.length === size &&
        (result.total ?? 0) > index * size
      )
        result.more = true;
      if (result.cookie) cookies.current[index] = result.cookie;
      B({
        page: result,
        table,
        query: info.q ? override || model || info.q : undefined,
        index,
        xml: text,
        size,
      });
      if (index === 1) log({ ...d, xml: text });
    } catch (e) {
      if (!controller.signal.aborted) {
        const message = (e as Error).message;
        if (message === "DISCONNECTED" || message === "401") stop();
        else E(message);
      }
    } finally {
      if (request.current === controller) Y(false);
    }
  }
  useEffect(() => {
    if (!active) return;
    const handler = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key === "Enter" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        void run();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  const change = () => {
    if (q) {
      if (!q.columns.length && table) {
        q.columns.push(
          q.aggregate
            ? { name: table.key, alias: "total", fn: "count" }
            : { name: table.primary },
        );
      }
      edit(compile(q), q);
    }
  };
  const props = q ? { q, meta, client, tables, logical, change } : undefined;
  const switchTable = (name: string) => {
    if (d.dirty && !confirm(t("Replace this query?", "Заменить запрос?")))
      return;
    const tab = tables.find((x) => x.name === name)!;
    const next = fresh(tab);
    load(compile(next));
    V("");
    B(undefined);
    update({ ...d, name: tab.label, xml: compile(next), dirty: true });
  };
  const sort = (k: string, shift: boolean) => {
    if (!q) return;
    const old = q.orders.find((o) => o.key === k);
    q.orders = shift ? q.orders.filter((o) => o.key !== k) : [];
    if (!old?.desc) q.orders.push({ key: k, desc: !!old });
    change();
    void run(1, q);
  };
  let url = "",
    why = "";
  try {
    if (parsed.q && table)
      url = odata(client.env.origin, table, parsed.q, meta);
    else why = parsed.reason || parsed.error;
  } catch (e) {
    why = (e as Error).message;
  }
  async function exportFile() {
    if (!snapshot) return;
    const controller = new AbortController(),
      signal = controller.signal;
    request.current = controller;
    Y(true);
    I(0);
    partialSet("");
    const rows: Row[] = [];
    let partial = "";
    try {
      if (range === "all") {
        let bytes = 0,
          cookie: string | undefined;
        for (let i = 1; ; i++) {
          try {
            const result = await client.read(
              snapshot.table,
              paged(snapshot.xml, snapshot.table, i, 250, cookie),
              signal,
            );
            signal.throwIfAborted();
            bytes += JSON.stringify(result.rows).length * 2;
            if (bytes > 24000000 || rows.length + result.rows.length > 50000) {
              partial = "Limit";
              break;
            }
            rows.push(...result.rows);
            I(rows.length);
            if (
              !result.more &&
              !(result.rows.length === 250 && (result.total ?? 0) > i * 250)
            )
              break;
            if (
              !result.rows.length ||
              /^\s*<fetch\b[^>]*\s(?:top|page|count|paging-cookie)\s*=/.test(
                snapshot.xml,
              )
            ) {
              partial = "Paging";
              break;
            }
            cookie = result.cookie;
          } catch (e) {
            signal.throwIfAborted();
            if (["DISCONNECTED", "401"].includes((e as Error).message)) {
              stop();
              return;
            }
            if (!rows.length) throw e;
            partial = (e as Error).message;
            break;
          }
        }
      } else rows.push(...(range === "page" ? snapshot.page.rows : selected));
      if (!rows.length) throw Error("0 rows");
      if (
        partial &&
        !confirm(
          t("Partial result. Download ", "Неполный результат. Скачать ") +
            rows.length +
            "? " +
            partial,
        )
      ) {
        partialSet(partial);
        return;
      }
      const worker = new Worker(new URL("./worker.ts", import.meta.url), {
        type: "module",
      });
      try {
        const data = await new Promise<Uint8Array>((resolve, reject) => {
          worker.onmessage = (e) =>
            e.data.error ? reject(Error(e.data.error)) : resolve(e.data.bytes);
          worker.onerror = () => reject(Error("Export"));
          signal.addEventListener("abort", () => reject(Error("Canceled")), {
            once: true,
          });
          worker.postMessage({
            rows,
            keys: keysOf(snapshot),
            mode: exportMode,
            format,
          });
        });
        signal.throwIfAborted();
        download("results" + (partial ? "-partial" : "") + "." + format, data);
        P("");
      } finally {
        worker.terminate();
      }
    } catch (e) {
      if (!signal.aborted) partialSet((e as Error).message);
    } finally {
      if (request.current === controller) Y(false);
    }
  }
  const messages: Record<string, string> = {
    "401": t(
      "Session expired. Sign in on the source tab.",
      "Сессия истекла. Войдите в исходной вкладке.",
    ),
    "403": t(
      "Access denied. Visible metadata does not grant row access.",
      "Доступ запрещён. Видимость таблицы не даёт права читать записи.",
    ),
    "429": t(
      "Rate limit reached. Try again later.",
      "Превышен лимит запросов. Повторите позже.",
    ),
    DISCONNECTED: t(
      "Source closed or identity changed. Restore the original tab or launch again.",
      "Вкладка закрыта или сменился пользователь. Верните исходную вкладку или откройте расширение заново.",
    ),
    URL_LIMIT: t(
      "Query exceeds the 32 KB URL limit. Reduce columns or filters.",
      "Запрос превышает 32 КБ. Сократите список полей или условий.",
    ),
    "400": t(
      "Dataverse rejected the query. Check fields and operators.",
      "Dataverse отклонил запрос. Проверьте поля и операторы.",
    ),
  };
  return (
    <article hidden={!active}>
      <div className="row toolbar">
        <label>
          {t("Table", "Таблица")}
          <Picker
            label={t("Table", "Таблица")}
            icon={<Table20Regular />}
            value={table?.name || ""}
            options={tables.map((x) => [
              x.name,
              logical ? x.name : x.label,
              x.name + " · " + x.schema,
            ])}
            change={switchTable}
            placeholder={t("Select table", "Выберите таблицу")}
          />
        </label>
        <label>
          {t("View", "Представление")}
          <Picker
            label={t("View", "Представление")}
            value={view}
            options={views.map((v, i) => [String(i), v.name])}
            change={(v) => {
              if (
                !d.dirty ||
                (table && compile(fresh(table)) === d.xml) ||
                confirm(
                  t(
                    "Replace query with this view?",
                    "Заменить запрос представлением?",
                  ),
                )
              ) {
                load(views[+v].xml);
                V(v);
              }
            }}
            placeholder={t("Custom query", "Свой запрос")}
          />
        </label>
        <button
          className="bordered"
          disabled={!props || (xml && !parsed.q)}
          onClick={() => P("cols")}
        >
          <TableColumnAdd20Regular />
          {t("Columns", "Столбцы")} <small>{q?.columns.length}</small>
        </button>
        <span className="spacer" />
        <button disabled={!d.xml} onClick={() => save(d)}>
          <Save20Regular />
          {t("Save", "Сохранить")}
        </button>
        <Menu
          label={
            <>
              <MoreHorizontal20Regular />
              {t("More", "Ещё")}
            </>
          }
        >
          <button onClick={() => rename(d)}>
            {t("Rename", "Переименовать")}
          </button>
          <button onClick={() => open({ ...d, name: d.name + " (2)" })}>
            {t("Duplicate", "Дублировать")}
          </button>
          <button
            onClick={() => {
              reload();
              E("");
            }}
          >
            {t("Refresh metadata", "Обновить метаданные")}
          </button>
          <button onClick={() => P("url")}>OData URL</button>
          <button
            onClick={() => {
              X(true);
              H(false);
            }}
          >
            FetchXML
          </button>
        </Menu>
        <button
          className="primary"
          disabled={blocked || (!busy && (!table || !!parsed.error))}
          onClick={() => (busy ? cancel() : run())}
        >
          <Play16Filled />
          {busy ? t("Cancel", "Отмена") : t("Run", "Запустить")}
          <kbd>Ctrl ↵</kbd>
        </button>
      </div>
      {err && (
        <div role="alert" className="error row">
          {messages[err] ||
            t(
              "Check query or connection · ",
              "Проверьте запрос или подключение · ",
            ) + err}
          <button
            onClick={async () => {
              try {
                await client.verify();
                E("");
                reload();
              } catch (e) {
                E((e as Error).message);
              }
            }}
          >
            {t("Reconnect", "Переподключить")}
          </button>
          <button onClick={() => run()}>{t("Retry", "Повторить")}</button>
          <button onClick={() => E("")}>×</button>
        </div>
      )}
      {!max && (
        <div className="query" style={{ height }}>
          <div className="row subbar">
            <button
              disabled={!!d.xml && !parsed.q}
              className={!xml ? "chosen" : ""}
              onClick={() => X(false)}
            >
              <Filter20Regular />
              {t("Filters", "Фильтры")}
            </button>
            <button className={xml ? "chosen" : ""} onClick={() => X(true)}>
              <Code20Regular />
              FetchXML
            </button>
            <button onClick={() => P("url")}>OData</button>
            <span className="spacer" />
            {xml ? (
              <>
                <label
                  className="import"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter")
                      e.currentTarget.querySelector("input")?.click();
                  }}
                >
                  {t("Import", "Импорт")}
                  <input
                    type="file"
                    accept=".xml"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const text = await f.text();
                        edit(text, inspect(text).q);
                      }
                    }}
                  />
                </label>
                <button
                  aria-label={t("Copy XML", "Копировать XML")}
                  onClick={() => copy(d.xml)}
                >
                  <Copy16Regular />
                </button>
                <button
                  aria-label={t("Download XML", "Скачать XML")}
                  onClick={() => download("query.xml", d.xml)}
                >
                  <ArrowDownload20Regular />
                </button>
                {!parsed.q && q && (
                  <button onClick={() => load(compile(q))}>
                    {t("Restore builder", "Вернуть редактор")}
                  </button>
                )}
              </>
            ) : (
              q && (
                <button
                  onClick={() => {
                    q.filter.items = [];
                    q.links = [];
                    q.columns = q.columns.filter((c) => !c.source);
                    q.orders = q.orders.filter((o) =>
                      q.columns.some((c) => key(c) === o.key),
                    );
                    change();
                  }}
                >
                  {t("Clear filters", "Очистить фильтры")}
                </button>
              )
            )}
            <button title={t("Collapse", "Свернуть")} onClick={() => H(true)}>
              <ChevronUp16Regular />
            </button>
          </div>
          {xml ? (
            <>
              {(parsed.error || parsed.reason) && (
                <div className={parsed.error ? "error" : "warn"}>
                  {parsed.error
                    ? t("Invalid XML · ", "Ошибка XML · ") +
                      parsed.error.split("caused by Error: ").at(-1)
                    : t(
                        "XML only · builder cannot represent ",
                        "Только XML · редактор не поддерживает ",
                      ) + parsed.reason}
                </div>
              )}
              <div className="editor">
                <pre
                  ref={code}
                  aria-hidden
                  dangerouslySetInnerHTML={{
                    __html: Prism.highlight(
                      d.xml + "\n",
                      Prism.languages.markup,
                      "markup",
                    ),
                  }}
                />
                <textarea
                  spellCheck={false}
                  aria-label="FetchXML"
                  wrap="off"
                  value={d.xml}
                  onScroll={(e) => {
                    code.current!.scrollTop = e.currentTarget.scrollTop;
                    code.current!.scrollLeft = e.currentTarget.scrollLeft;
                  }}
                  onChange={(e) => {
                    const text = e.target.value;
                    edit(text, inspect(text).q);
                  }}
                />
              </div>
            </>
          ) : (
            <div className="builder">
              {props && table ? (
                meta[table.name] ? (
                  <Builder {...props} />
                ) : (
                  <progress />
                )
              ) : (
                <p>
                  {t(
                    "Choose a table to start.",
                    "Выберите таблицу, чтобы начать.",
                  )}
                </p>
              )}
            </div>
          )}
          <div
            className="split"
            role="separator"
            tabIndex={0}
            aria-label="Resize"
            onKeyDown={(e) => {
              if (["ArrowDown", "ArrowUp"].includes(e.key))
                J(
                  Math.max(
                    110,
                    Math.min(
                      innerHeight - 260,
                      height + (e.key === "ArrowDown" ? 20 : -20),
                    ),
                  ),
                );
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                J(
                  Math.max(
                    110,
                    Math.min(innerHeight - 260, height + e.movementY),
                  ),
                );
            }}
          />
        </div>
      )}
      {max && (
        <button className="restore" onClick={() => H(false)}>
          <ChevronDown16Regular />
          {t("Show query", "Показать запрос")}
        </button>
      )}
      <Grid
        key={snapshot?.table.name}
        s={snapshot}
        {...{ meta, stale, busy, run, sort, size, max, mode, logical }}
        origin={client.env.origin}
        resize={Z}
        toggle={() => H(!max)}
        exportRows={(rows) => {
          select(rows);
          G(rows.length ? "selected" : "page");
          A(mode);
          P("export");
          partialSet("");
        }}
        setMode={U}
        setLogical={L}
      />
      {panel === "cols" && props && (
        <Dialog
          title={t("Columns & sorting", "Столбцы и сортировка")}
          close={() => P("")}
        >
          <Columns {...props} />
          <button className="primary" onClick={() => P("")}>
            {t("Done", "Готово")}
          </button>
        </Dialog>
      )}
      {panel === "url" && (
        <Dialog title="OData URL" close={() => P("")}>
          <code>
            {url ||
              t("No equivalent URL · ", "Нет эквивалентного URL · ") + why}
          </code>
          <button disabled={!url} onClick={() => copy(url)}>
            {t("Copy", "Копировать")}
          </button>
        </Dialog>
      )}
      {panel === "export" && (
        <Dialog
          title={t("Export results", "Экспорт результатов")}
          close={() => {
            cancel();
            P("");
          }}
        >
          <select
            aria-label="Format"
            value={format}
            onChange={(e) => F(e.target.value)}
          >
            {["xlsx", "csv", "json"].map((x) => (
              <option key={x} value={x}>
                {x.toUpperCase()}
              </option>
            ))}
          </select>
          <select
            aria-label="Scope"
            value={range}
            onChange={(e) => G(e.target.value)}
          >
            <option value="selected" disabled={!selected.length}>
              {t("Selected", "Выбранные")} ({selected.length})
            </option>
            <option value="page">
              {t("Current page", "Текущая страница")}
            </option>
            <option value="all">{t("All pages", "Все страницы")}</option>
          </select>
          <select
            aria-label="Export values"
            value={exportMode}
            onChange={(e) => A(e.target.value as Mode)}
          >
            {["formatted", "raw", "both"].map((x) => (
              <option key={x} value={x}>
                {t(
                  x,
                  (
                    {
                      formatted: "Форматированные",
                      raw: "Исходные",
                      both: "Оба вида",
                    } as Record<string, string>
                  )[x],
                )}
              </option>
            ))}
          </select>
          {busy && (
            <>
              <progress />
              {progress}
            </>
          )}
          {partial && <p>{partial}</p>}
          <button
            className="primary"
            onClick={() => (busy ? cancel() : exportFile())}
          >
            {busy ? t("Cancel", "Отмена") : t("Download", "Скачать")}
          </button>
        </Dialog>
      )}
    </article>
  );
}
