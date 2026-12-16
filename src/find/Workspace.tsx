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
import { Dialog, Menu, Picker, useT, useDecision } from "../ui";
import { ConversionIssue, explain } from "./odata";
import { scope, type Table, type Mode, type Row, type View } from "../types";
import { Builder } from "./Builder";
import { Columns, type Presets } from "./Columns";
import {
  compile,
  formatView,
  fresh,
  key,
  linkPaths,
  links,
  odata,
  paged,
  parse,
  validate,
  withoutViewIds,
  type Catalog,
  type Query,
} from "./query";
import Grid, { copy, keysOf, type Snapshot } from "./Grid";
import { download } from "./export";
import { excelPlan, excelMessage, prepareExcel } from "./reimport";
import { linkLabel } from "./Related";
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
  const ask = useDecision();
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
      void ask({
        title: t("Unable to save", "Не удалось сохранить"),
        message: t(
          "Browser storage is full. Clear old searches and try again.",
          "Хранилище браузера заполнено. Очистите старые запросы и попробуйте снова.",
        ),
      });
      return false;
    }
  }
  function update(d: Doc) {
    D((old) => old.map((o) => (o.id === d.id ? d : o)));
  }
  function open(doc?: View) {
    const d = {
      name: doc?.name || t("New query", "Новый запрос"),
      xml: withoutViewIds(doc?.xml || ""),
      id: uid(),
      dirty: false,
    };
    D((old) => [...old, d]);
    S(d.id);
    P("");
  }
  async function close(d: Doc) {
    if (
      d.dirty &&
      !(await ask({
        title: t("Discard changes?", "Не сохранять изменения?"),
        message: d.name,
        action: t("Discard", "Закрыть без сохранения"),
        destructive: true,
      }))
    )
      return;
    const rest = docs.filter((o) => o !== d);
    D(rest);
    if (d.id === selected) S(rest[0]?.id || "");
    if (!rest.length) open();
  }
  async function rename(d: Doc) {
    const name = await ask({
      title: t("Rename query", "Переименовать запрос"),
      initial: d.name,
      action: t("Rename", "Переименовать"),
    });
    if (name) update({ ...d, name, dirty: true });
  }
  async function save(d: Doc) {
    const name = await ask({
      title: t("Save query", "Сохранить запрос"),
      message: t(
        "Saved in this browser for your account. Filters may contain sensitive information.",
        "Запрос сохранится в этом браузере для вашей учётной записи. Фильтры могут содержать личные данные.",
      ),
      initial: d.name,
      action: t("Save", "Сохранить"),
    });
    if (
      !name ||
      (saved.some((s) => s.name === name) &&
        !(await ask({
          title: t("Replace saved query?", "Заменить сохранённый запрос?"),
          message: name,
          action: t("Replace", "Заменить"),
        })))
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
              void ask({
                title: t(
                  "No matching authenticated tab",
                  "Нет подходящей вкладки",
                ),
                message: t(
                  "Open the extension in the original organization with the same account.",
                  "Откройте расширение в исходной организации с той же учётной записью.",
                ),
              });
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
            onClick={async () => {
              if (
                (await ask({
                  title:
                    panel === "saved"
                      ? t(
                          "Delete all saved queries?",
                          "Удалить все сохранённые запросы?",
                        )
                      : t("Clear history?", "Очистить историю?"),
                  action: t("Clear", "Очистить"),
                  destructive: true,
                })) &&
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
  const ask = useDecision();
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
    [review, setReview] = useState<{
      bytes: Uint8Array;
      headers: string[];
      requested: number;
    }>(),
    [forImport, setForImport] = useState(false),
    [format, F] = useState("xlsx"),
    [range, G] = useState("page"),
    [exportMode, A] = useState<Mode>("formatted"),
    [progress, I] = useState(0),
    [partial, partialSet] = useState("");
  const memory = useRef<Presets>({});
  const [columnSource, setColumnSource] = useState("");
  const openColumns = (alias = "") => {
    setColumnSource(alias);
    P("cols");
  };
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
    setReview(undefined);
    Y(false);
  }
  function edit(text: string, next?: Query) {
    text = withoutViewIds(text);
    if (view && text !== views[Number(view)]?.xml) V("");
    cancel();
    E("");
    cookies.current = [];
    update({ ...d, xml: text, dirty: true });
    if (next) Q(next);
  }
  function load(text: string, fromView = false) {
    memory.current = {};
    const info = inspect(text);
    edit(fromView && info.q ? formatView(text) : text, info.q);
    if (fromView) {
      B(undefined);
      select([]);
    }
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
      if (info.q) {
        // A selected view can introduce links before the metadata effect finishes.
        const catalog = { ...meta };
        await Promise.all(
          names.split(",").map(async (name) => {
            catalog[name] ??= await client.meta(name, lang);
          }),
        );
        controller.signal.throwIfAborted();
        validate(override || model || info.q, catalog);
      }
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
      if (model && linkPaths(q).length > linkPaths(model).length) {
        J((h) => Math.max(h, Math.min(320, innerHeight - 300)));
      }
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
  const props = q
    ? { q, meta, client, tables, logical, change, openColumns }
    : undefined;
  const switchTable = async (name: string) => {
    if (
      d.dirty &&
      !(await ask({
        title: t("Switch tables?", "Сменить таблицу?"),
        message: t(
          "Your current columns and filters will be replaced.",
          "Текущие столбцы и фильтры будут заменены.",
        ),
        action: t("Switch", "Сменить"),
      }))
    )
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
  let url = "";
  let issue: unknown;
  try {
    if (panel === "url" && parsed.q && table)
      url = odata(client.env.origin, table, parsed.q, meta);
    else
      issue = new ConversionIssue(
        parsed.reason ? "xml" : parsed.error && d.xml ? "syntax" : "table",
        parsed.reason,
      );
  } catch (e) {
    issue = e;
  }
  const reason = explain(issue, lang);
  const plan =
    panel === "export" && snapshot
      ? excelPlan(snapshot.table, snapshot.query, meta, stale)
      : undefined;
  const restriction =
    plan?.reason || (!client.exportExcel ? "EXCEL_UNAVAILABLE" : "");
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
      let excel: Awaited<ReturnType<typeof prepareExcel>> | undefined;
      if (forImport) {
        if (restriction || !plan || !snapshot.query)
          throw Error(restriction || "EXCEL_QUERY");
        excel = await prepareExcel(
          client,
          snapshot.table,
          snapshot.query,
          plan.fields,
          range === "all"
            ? undefined
            : range === "page"
              ? snapshot.page.rows
              : selected,
          signal,
          I,
        );
      } else if (range === "all") {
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
      if (!excel && !rows.length) throw Error("0 rows");
      if (
        partial &&
        !(await ask({
          title: t(
            "Download incomplete results?",
            "Скачать неполный результат?",
          ),
          message:
            t("Rows available: ", "Получено строк: ") +
            rows.length +
            " · " +
            partial,
          action: t("Download", "Скачать"),
        }))
      ) {
        partialSet(partial);
        return;
      }
      signal.throwIfAborted();
      const worker = new Worker(new URL("./worker.ts", import.meta.url), {
        type: "module",
      });
      try {
        const { bytes, headers } = await new Promise<{
          bytes: Uint8Array;
          headers?: string[];
        }>((resolve, reject) => {
          worker.onmessage = (e) =>
            e.data.error ? reject(Error(e.data.error)) : resolve(e.data);
          worker.onerror = () => reject(Error("Export"));
          signal.addEventListener("abort", () => reject(Error("Canceled")), {
            once: true,
          });
          worker.postMessage(
            excel
              ? { excel }
              : {
                  rows,
                  keys: keysOf(snapshot),
                  mode: exportMode,
                  format,
                },
          );
        });
        signal.throwIfAborted();
        if (excel) {
          if (!headers?.length) throw Error("EXCEL_COLUMNS");
          if (headers.length !== excel.fieldCount) {
            setReview({ bytes, headers, requested: excel.fieldCount });
            return;
          }
          download(snapshot.table.name + "-dynamics.xlsx", bytes);
        } else
          download(
            "results" + (partial ? "-partial" : "") + "." + format,
            bytes,
          );
        P("");
      } finally {
        worker.terminate();
      }
    } catch (e) {
      if (!signal.aborted) {
        const message = (e as Error).message;
        if (message === "401" || message === "DISCONNECTED") stop();
        else partialSet(forImport ? excelMessage(message, t) : message);
      }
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
            stacked="table"
            label={t("Table", "Таблица")}
            icon={<Table20Regular />}
            value={table?.name || ""}
            options={tables.map((x) => [
              x.name,
              logical ? x.name : x.label,
              x.label === x.name ? undefined : logical ? x.label : x.name,
              x.schema,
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
            change={async (v) => {
              if (
                !d.dirty ||
                (table && compile(fresh(table)) === d.xml) ||
                (await ask({
                  title: t(
                    "Replace current query?",
                    "Заменить текущий запрос?",
                  ),
                  message:
                    t(
                      "Load columns, filters and sorting from ",
                      "Загрузить столбцы, условия и сортировку из представления «",
                    ) +
                    views[+v].name +
                    t("?", "»?"),
                  action: t("Replace", "Заменить"),
                }))
              ) {
                load(views[+v].xml, true);
                V(v);
              }
            }}
            placeholder={t("Custom query", "Свой запрос")}
          />
        </label>
        <button
          className="bordered"
          disabled={!props || !table || (xml && !parsed.q)}
          onClick={() => openColumns()}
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
                    q.columns = q.columns.filter(
                      (c) =>
                        !c.source ||
                        q.lookups?.some((l) => l.alias === c.source),
                    );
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
        tables={tables}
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
          setForImport(false);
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
          <Columns
            {...props}
            initialSource={columnSource}
            memory={memory}
            close={() => P("")}
          />
        </Dialog>
      )}
      {panel === "url" && (
        <Dialog title="OData URL" close={() => P("")}>
          {url ? (
            <>
              <code>{url}</code>
              <button className="primary" onClick={() => copy(url)}>
                <Copy16Regular />
                {t("Copy URL", "Копировать ссылку")}
              </button>
            </>
          ) : (
            <div className="conversion">
              <strong>
                {t(
                  "Cannot create an equivalent URL",
                  "Не удалось создать равнозначную ссылку",
                )}
              </strong>
              <p>{reason.message}</p>
              {reason.detail && <code>{reason.detail}</code>}
              <button
                className="bordered"
                onClick={() => {
                  P("");
                  H(false);
                  X(true);
                }}
              >
                <Code20Regular />
                {t("Open FetchXML", "Открыть FetchXML")}
              </button>
            </div>
          )}
        </Dialog>
      )}
      {panel === "export" && snapshot && review && (
        <Dialog
          title={t("Review Excel columns", "Проверьте столбцы Excel")}
          close={() => {
            cancel();
            P("");
          }}
        >
          <div className="export-settings">
            <p>
              {t(
                `Record IDs match. Columns requested — ${review.requested}. Visible columns returned by Dynamics — ${review.headers.length}.`,
                `В запросе столбцов — ${review.requested}, в файле Dynamics — ${review.headers.length}. Идентификаторы всех записей совпадают.`,
              )}
            </p>
            <div className="source-panel">
              <strong>
                {t(
                  "Visible columns in the workbook",
                  "Видимые столбцы в файле",
                )}
              </strong>
              <ol className="export-fields">
                {review.headers.map((name, index) => (
                  <li key={index}>
                    <div>
                      <small>{index + 1}. </small>
                      {name}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <p>
              {t(
                "You can save the original workbook or go back to the export settings.",
                "Можно сохранить исходный файл Dynamics или вернуться к настройкам экспорта.",
              )}
            </p>
            <div className="row">
              <span className="spacer" />
              <button onClick={() => setReview(undefined)}>
                {t("Back", "Назад")}
              </button>
              <button
                className="primary"
                onClick={() => {
                  download(
                    snapshot.table.name + "-dynamics.xlsx",
                    review.bytes,
                  );
                  setReview(undefined);
                  P("");
                }}
              >
                {t("Save original XLSX", "Сохранить исходный XLSX")}
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {panel === "export" && snapshot && plan && !review && (
        <Dialog
          title={t("Export results", "Экспорт результатов")}
          close={() => {
            cancel();
            P("");
          }}
        >
          <div className="export-settings">
            <div className="view-modes">
              <button
                disabled={busy}
                aria-pressed={!forImport}
                onClick={() => {
                  setForImport(false);
                  partialSet("");
                }}
              >
                <Table20Regular />
                {t("Standard export", "Обычный экспорт")}
              </button>
              <button
                disabled={busy}
                aria-pressed={forImport}
                onClick={() => {
                  setForImport(true);
                  partialSet("");
                }}
              >
                <ArrowDownload20Regular />
                {t("For Dynamics import", "Для импорта в Dynamics")}
              </button>
            </div>
            {forImport && restriction ? (
              <div className="export-warning" role="alert">
                {excelMessage(restriction, t)}
              </div>
            ) : (
              <>
                {!forImport && (
                  <label>
                    {t("Format", "Формат")}
                    <select
                      disabled={busy}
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
                  </label>
                )}
                <label>
                  {t("Records", "Записи")}
                  <select
                    disabled={busy}
                    aria-label="Scope"
                    value={range}
                    onChange={(e) => {
                      G(e.target.value);
                      partialSet("");
                    }}
                  >
                    <option value="selected" disabled={!selected.length}>
                      {t("Selected", "Выбранные")} ({selected.length})
                    </option>
                    <option value="page">
                      {t("Current page", "Текущая страница")} (
                      {snapshot.page.rows.length})
                    </option>
                    <option value="all">
                      {t("All pages", "Все страницы")}
                    </option>
                  </select>
                </label>
                {forImport ? (
                  <>
                    <div className="source-panel">
                      <strong>
                        {t("Columns in Excel", "Столбцы в Excel")} (
                        {plan.fields.length})
                      </strong>
                      <ul className="export-fields">
                        {plan.preview.map((field) => {
                          const q = snapshot.query;
                          const link =
                            q && field.source
                              ? links(q).find((l) => l.alias === field.source)
                              : undefined;
                          const source =
                            link && q
                              ? linkLabel(
                                  { q, meta, tables, logical: false },
                                  link,
                                )
                              : snapshot.table.label;
                          return (
                            <li key={field.key} title={field.key}>
                              <div>
                                <small>{source} · </small>
                                {field.label}
                              </div>
                              <span
                                className={field.editable ? "editable" : ""}
                              >
                                {field.editable
                                  ? t("Editable", "Можно менять")
                                  : t("For reference", "Для справки")}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                    <p>
                      {plan.preview.some((field) => field.editable)
                        ? t(
                            "Only editable fields on the primary record can be updated. Keep the headers and three hidden columns intact. Import the XLSX in the same environment.",
                            "При импорте обновляются только изменяемые поля основной записи. Сохраните заголовки и три скрытых столбца. Импортируйте XLSX в той же среде.",
                          )
                        : t(
                            "All selected columns are for reference. Add an editable field from the primary table to update records.",
                            "Все выбранные поля выгружаются для справки. Чтобы обновить записи, добавьте изменяемое поле основной таблицы.",
                          )}
                    </p>
                  </>
                ) : (
                  <label>
                    {t("Values", "Значения")}
                    <select
                      disabled={busy}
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
                  </label>
                )}
              </>
            )}
            {busy && (
              <div className="row" role="status">
                <progress />
                {forImport
                  ? t("Preparing workbook…", "Подготовка файла…")
                  : null}{" "}
                {progress || ""}
              </div>
            )}
            {partial && (
              <div className="export-warning" role="alert">
                {partial}
              </div>
            )}
            <div className="row">
              <span className="spacer" />
              {!busy && (
                <button onClick={() => P("")}>{t("Cancel", "Отмена")}</button>
              )}
              <button
                className="primary"
                disabled={!busy && forImport && !!restriction}
                onClick={() => (busy ? cancel() : exportFile())}
              >
                {busy
                  ? t("Cancel", "Отмена")
                  : forImport
                    ? t("Download XLSX", "Скачать XLSX")
                    : t("Download", "Скачать")}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </article>
  );
}
