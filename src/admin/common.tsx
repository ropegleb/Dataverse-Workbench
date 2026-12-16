import {
  useEffect,
  useState,
  useContext,
  createContext,
  type ReactNode,
} from "react";
import {
  Checkmark16Regular,
  Copy16Regular,
  Search16Regular,
} from "@fluentui/react-icons";
import type { Client, Lang, Row, Table } from "../types";
import { guid } from "../types";
import { normalizeId, read, rows, show, type Diff } from "./api";
export type Person = { id: string; name: string; email?: string };
type Context = {
  client: Client;
  lang: Lang;
  t: (en: string, ru: string) => string;
};
export const AdminContext = createContext<Context>(null!);
export const useAdmin = () => useContext(AdminContext);

export function useLoad<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T>,
  delay = 0,
) {
  const [state, set] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!key) {
      set(undefined);
      return;
    }
    const c = new AbortController();
    const timer = setTimeout(
      () =>
        load(c.signal)
          .then((data) => {
            if (!c.signal.aborted) set({ key, data });
          })
          .catch((e) => {
            if (!c.signal.aborted) set({ key, error: e.message || "ERROR" });
          }),
      delay,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [key]);
  return state?.key === key ? state : { key };
}
export function Notice({
  error,
  children,
}: {
  error?: string;
  children?: ReactNode;
}) {
  const { t } = useAdmin();
  const text =
    error === "403"
      ? t(
          "You do not have permission to read this data.",
          "Недостаточно прав для чтения этих данных.",
        )
      : error === "404"
        ? t(
            "Record or operation unavailable.",
            "Запись или операция недоступна.",
          )
        : error === "401" || error === "DISCONNECTED"
          ? t(
              "The session changed. Reopen Workbench.",
              "Сеанс изменился. Откройте Workbench заново.",
            )
          : error === "429"
            ? t(
                "Too many requests. Try again later.",
                "Слишком много запросов. Повторите позже.",
              )
            : t(
                "Could not retrieve data. Check your connection and access.",
                "Не удалось получить данные. Проверьте подключение и права.",
              );
  return (
    <div className="ad-notice" role={error ? "alert" : "status"}>
      {error
        ? text + (/^\d{3}$/.test(error) ? " · HTTP " + error : "")
        : children || t("Loading…", "Загрузка…")}
    </div>
  );
}
export function Copy({ value }: { value: string }) {
  const { t } = useAdmin();
  const [state, set] = useState("");
  useEffect(() => {
    if (state) {
      const timer = setTimeout(() => set(""), 1500);
      return () => clearTimeout(timer);
    }
  }, [state]);
  const title =
    state === "ok"
      ? t("Copied", "Скопировано")
      : state
        ? t("Copy failed", "Ошибка копирования")
        : t("Copy", "Скопировать");
  return value ? (
    <button
      className="dv-copy"
      title={title}
      aria-label={title}
      onClick={() =>
        navigator.clipboard.writeText(value).then(
          () => set("ok"),
          () => set("error"),
        )
      }
    >
      {state === "ok" ? (
        <Checkmark16Regular />
      ) : state ? (
        "!"
      ) : (
        <Copy16Regular />
      )}
    </button>
  ) : null;
}
export function Facts({ items }: { items: [string, unknown][] }) {
  return (
    <dl className="ad-facts">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>
            <span>{v == null || v === "" ? "—" : String(v)}</span>
            <Copy value={String(v ?? "")} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function Search({
  value,
  set,
  label,
}: {
  value: string;
  set: (s: string) => void;
  label: string;
}) {
  return (
    <div className="ad-search">
      <Search16Regular />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        maxLength={140}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  );
}
export function toPerson(r: Row): Person {
  return {
    id: String(r.systemuserid),
    name:
      show(r, "fullname") || show(r, "domainname") || String(r.systemuserid),
    email: show(r, "internalemailaddress") || show(r, "domainname"),
  };
}
export function Picker({
  label,
  value,
  choose,
  table,
  except,
}: {
  label: string;
  value?: Person;
  choose: (v: Person) => void;
  table?: Table;
  except?: string;
}) {
  const { client, t } = useAdmin();
  const [open, set] = useState(false),
    [term, search] = useState("");
  const key = normalizeId(term);
  const { data, error } = useLoad(
    open ? [label, term].join(":") : "",
    async (signal) => {
      if (table) {
        if (guid.test(key)) {
          const url = URL.canParse(term.trim()) ? new URL(term.trim()) : null;
          if (
            url &&
            (url.origin !== client.env.origin ||
              (url.searchParams.get("etn") &&
                url.searchParams.get("etn") !== table.name))
          )
            return [];
          return [{ id: key, name: key }];
        }
        if (!term.trim()) return [];
        return (await client.lookup(table, term)).map(([id, name]) => ({
          id,
          name: name || id,
          email: id,
        }));
      }
      return rows(await read(client, { kind: "search", term }, signal)).map(
        toPerson,
      );
    },
    240,
  );
  const results = data?.filter(
    (p) => p.id.toLowerCase() !== except?.toLowerCase(),
  );
  return (
    <div
      className="ad-picker"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set(false);
      }}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.stopPropagation();
          set(false);
        }
      }}
    >
      <button
        aria-expanded={open}
        onClick={() => {
          search("");
          set(!open);
        }}
      >
        <span>
          <small>{label}</small>
          <strong>{value?.name || t("Select…", "Выбрать…")}</strong>
        </span>
        <Search16Regular />
      </button>
      {open && (
        <div className="ad-pop">
          <input
            type="search"
            autoFocus
            maxLength={400}
            placeholder={
              table
                ? t("Name, GUID or record URL", "Название, GUID или URL записи")
                : t("Name, email or GUID", "Имя, почта или GUID")
            }
            value={term}
            onChange={(e) => search(e.target.value)}
          />
          {!results ? (
            <Notice error={error} />
          ) : !results.length ? (
            <Notice>
              {!term && table
                ? t("Start typing a name", "Начните вводить название")
                : t("No matches", "Совпадений нет")}
            </Notice>
          ) : (
            results.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  choose(p);
                  set(false);
                }}
              >
                <strong>{p.name}</strong>
                <small>{p.email || p.id}</small>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
export function DiffTable({
  diff,
  a,
  b,
  only = true,
  membership,
}: {
  diff: Diff[];
  a: string;
  b: string;
  only?: boolean;
  membership?: "teams" | "roles";
}) {
  const { t } = useAdmin();
  const [text, search] = useState(""),
    [different, filter] = useState(only);
  const subset = diff.filter(
    (d) =>
      (!different || d.different) &&
      [d.key, d.label, d.left, d.right]
        .join(" ")
        .toLowerCase()
        .includes(text.trim().toLowerCase()),
  );
  return (
    <div className="ad-diff">
      <div className="ad-controls">
        <Search
          value={text}
          set={search}
          label={t("Search names and values", "Поиск по названиям и значениям")}
        />
        <label>
          <input
            type="checkbox"
            checked={different}
            onChange={(e) => filter(e.target.checked)}
          />
          {t("Differences only", "Только различия")}
        </label>
        <small>
          {subset.length} / {diff.length}
        </small>
      </div>
      <div className="ad-grid-wrap">
        <table>
          <thead>
            <tr>
              <th>{t("Property", "Параметр")}</th>
              <th>{a}</th>
              <th>{b}</th>
            </tr>
          </thead>
          <tbody>
            {subset.map((d) => (
              <tr key={d.key} data-diff={d.different}>
                <td>
                  <b>{d.label}</b>
                  {!membership && d.label !== d.key && <small>{d.key}</small>}
                </td>
                {[d.left, d.right].map((v, i) => (
                  <td key={i}>
                    <div className="ad-value">
                      {membership ? (
                        <>
                          <b className="ad-member" data-present={!!v} title={v}>
                            {v ? <Checkmark16Regular /> : null}
                            {membership === "teams"
                              ? v
                                ? t("Member", "В команде")
                                : t("Not a member", "Не состоит")
                              : v
                                ? t("Assigned", "Назначена")
                                : t("Not assigned", "Не назначена")}
                          </b>
                          {v && <Copy value={v.split(" · ").at(-1)!} />}
                        </>
                      ) : (
                        <>
                          <span>{v || "—"}</span>
                          <Copy value={v} />
                        </>
                      )}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!subset.length && (
          <Notice>{t("No matching items", "Нет подходящих строк")}</Notice>
        )}
      </div>
    </div>
  );
}
