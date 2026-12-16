import { useEffect, useState } from "react";
import { ArrowClockwise20Regular } from "@fluentui/react-icons";
import { read, rows, show, type JournalQuery } from "./api";
import { Copy, Facts, Notice, Search, useAdmin } from "./common";
import type { AdminId } from "./tools";
import type { Row } from "../types";

export function Journal({
  kind,
  initial,
  navigate,
}: {
  kind: JournalQuery["kind"];
  initial: string;
  navigate: (id: AdminId, traceId?: string) => void;
}) {
  const { client, t, lang } = useAdmin();
  const trace = kind === "traces";
  const [term, search] = useState(initial),
    [status, filter] = useState(""),
    [entity, table] = useState(""),
    [message, event] = useState("");
  const [period, changePeriod] = useState(initial ? 0 : 24),
    [limit, increase] = useState(100),
    [live, toggle] = useState(false);
  const [version, reload] = useState(0),
    [busy, loading] = useState(false);
  const [selected, pick] = useState(""),
    [result, set] = useState<{ list: Row[]; key: string; time: Date }>(),
    [error, fail] = useState("");
  const key = JSON.stringify([
    term,
    entity,
    message,
    period,
    status,
    limit,
    kind,
  ]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number;
    fail("");
    async function load() {
      if (!document.hidden || !live) {
        loading(true);
        try {
          const since = period
            ? new Date(Date.now() - period * 3600000).toISOString()
            : "";
          const list = rows(
            await read(
              client,
              { kind, term, entity, message, status, since, limit },
              signal,
            ),
          );
          if (!signal.aborted) {
            set({ list, key, time: new Date() });
            fail("");
          }
        } catch (e) {
          if (!signal.aborted) {
            fail((e as Error).message || "ERROR");
            set(undefined);
            toggle(false);
          }
          return;
        } finally {
          if (!signal.aborted) loading(false);
        }
      }
      if (live && !signal.aborted) timer = window.setTimeout(load, 15000);
    }
    timer = window.setTimeout(load, 300);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [key, version, live, client]);
  const list = result?.key === key ? result.list : undefined;
  const id = (r: Row) =>
    show(r, trace ? "plugintracelogid" : "asyncoperationid");
  const name = (r: Row) => show(r, trace ? "typename" : "name") || id(r);
  const entityName = (r: Row) =>
    show(r, trace ? "primaryentity" : "primaryentitytype");
  const failed = (r: Row) =>
    trace ? !!r.exceptiondetails : r.statuscode === 31;
  const date = (d: unknown) =>
    d
      ? new Date(String(d)).toLocaleString(lang === "ru" ? "ru-RU" : "en-GB")
      : "";
  const matches = (list || []).find((r) => id(r) === selected) || list?.[0];
  const jobStates: Record<string, string> = {
    "0": t("Waiting for resources", "Ожидание ресурсов"),
    10: t("Waiting", "Ожидание"),
    20: t("In progress", "Выполняется"),
    21: t("Pausing", "Приостановка"),
    22: t("Canceling", "Отменяется"),
    30: t("Succeeded", "Успешно"),
    31: t("Failed", "Ошибка"),
    32: t("Canceled", "Отменено"),
  };
  const state = (r: Row) =>
    trace
      ? failed(r)
        ? t("Exception", "Исключение")
        : t("Trace", "Трассировка")
      : jobStates[String(r.statuscode)] || show(r, "statuscode");
  const correlation = matches && show(matches, "correlationid");
  const actions = trace
    ? t("System Jobs", "Системные задания")
    : t("Plugin trace", "Журнал плагинов");
  const detail = matches;
  return (
    <>
      <div className="ad-controls">
        <Search
          value={term}
          set={search}
          label={
            trace
              ? t(
                  "Plugin name or Correlation ID",
                  "Имя плагина или Correlation ID",
                )
              : t(
                  "Job name or Correlation ID",
                  "Название задания или Correlation ID",
                )
          }
        />
        <select
          aria-label={t("Status", "Статус")}
          value={status}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">{t("All statuses", "Все статусы")}</option>
          {trace ? (
            <option value="errors">
              {t("Exceptions only", "Только ошибки")}
            </option>
          ) : (
            Object.entries(jobStates).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))
          )}
        </select>
        <select
          aria-label={t("Time range", "Период")}
          value={period}
          onChange={(e) => changePeriod(+e.target.value)}
        >
          {[
            [1, t("1 hour", "За час")],
            [24, t("24 hours", "За сутки")],
            [168, t("7 days", "За неделю")],
            [720, t("30 days", "За 30 дней")],
            [0, t("All time", "Всё время")],
          ].map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div className="ad-controls ad-log-filters">
        <input
          type="search"
          placeholder={t("Table · contact", "Таблица · contact")}
          value={entity}
          onChange={(e) => table(e.target.value)}
        />
        <input
          type="search"
          placeholder={t("Message · Update", "Сообщение · Update")}
          value={message}
          onChange={(e) => event(e.target.value)}
        />
        <span className="dv-spacer" />
        <small aria-live="polite">
          {busy
            ? t("Updating…", "Обновление…")
            : list && result
              ? list.length + " · " + result.time.toLocaleTimeString()
              : ""}
        </small>
        <label>
          <input
            type="checkbox"
            checked={live}
            onChange={(e) => toggle(e.target.checked)}
          />
          {t("Live · 15 s", "Авто · 15 с")}
        </label>
        <button
          className="ad-border"
          aria-label={t("Refresh log", "Обновить журнал")}
          onClick={() => reload((n) => n + 1)}
        >
          <ArrowClockwise20Regular />
        </button>
      </div>
      {error ? (
        <Notice error={error} />
      ) : !list ? (
        <Notice />
      ) : !detail ? (
        <Notice>
          {trace
            ? t(
                "No matching traces. Check the time range and tracing settings.",
                "Записей нет. Проверьте период и настройки трассировки.",
              )
            : t("No matching jobs", "Подходящих заданий нет")}
        </Notice>
      ) : (
        <div className="ad-log">
          <div className="ad-log-list" key={key}>
            {list.map((r) => (
              <button
                key={id(r)}
                className="ad-event"
                aria-current={id(r) === id(detail)}
                onClick={() => pick(id(r))}
              >
                <div>
                  <b data-fail={failed(r)}>{state(r)}</b>
                  <small>{date(r.createdon)}</small>
                </div>
                <strong>{name(r)}</strong>
                <small>
                  {[
                    entityName(r),
                    r.messagename,
                    trace && r.performanceexecutionduration != null
                      ? r.performanceexecutionduration + t(" ms", " мс")
                      : show(r, "operationtype"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </button>
            ))}
            {list.length >= limit &&
              (limit < 500 ? (
                <button
                  className="ad-more"
                  onClick={() => increase((v) => v + 100)}
                >
                  {t("Load 100 more", "Загрузить ещё 100")}
                </button>
              ) : (
                <Notice>
                  {t(
                    "Showing the latest 500. Narrow the filters.",
                    "Показаны последние 500. Уточните фильтры.",
                  )}
                </Notice>
              ))}
          </div>
          <div className="ad-log-detail" key={id(detail)}>
            <div className="ad-line">
              <b data-fail={failed(detail)}>{state(detail)}</b>
              <small>{date(detail.createdon)}</small>
            </div>
            <h2>{name(detail)}</h2>
            {correlation && (
              <div className="ad-line">
                <button
                  className="ad-border"
                  onClick={() => {
                    search(correlation);
                    table("");
                    event("");
                    filter("");
                    changePeriod(0);
                  }}
                >
                  {t("Same correlation", "Связанные события")}
                </button>
                <button
                  className="ad-border"
                  onClick={() =>
                    navigate(trace ? "jobs" : "traces", correlation)
                  }
                >
                  {actions} ↗
                </button>
              </div>
            )}
            {[
              [t("Exception", "Исключение"), detail.exceptiondetails],
              [t("Message", "Сообщение"), detail.friendlymessage],
              [
                trace
                  ? t("Trace text", "Текст трассировки")
                  : t("Details", "Подробности"),
                trace ? detail.messageblock : detail.message,
              ],
            ].map(([label, body], i) =>
              body ? (
                <div className="ad-block" key={i}>
                  <strong>{String(label)}</strong>
                  <Copy value={String(body)} />
                  <pre data-exception={i === 0}>{String(body)}</pre>
                </div>
              ) : null,
            )}
            <Facts
              items={[
                ["Correlation ID", correlation],
                ["ID", id(detail)],
                [t("Table", "Таблица"), entityName(detail)],
                [t("Message", "Сообщение"), detail.messagename],
                [t("Operation", "Тип операции"), show(detail, "operationtype")],
                ...((trace
                  ? [
                      [
                        t("Duration (ms)", "Длительность (мс)"),
                        detail.performanceexecutionduration,
                      ],
                      [t("Depth", "Глубина"), detail.depth],
                      [t("Mode", "Режим"), show(detail, "mode")],
                      ["Request ID", detail.requestid],
                      ["Step ID", detail.pluginstepid],
                    ]
                  : [
                      [t("Owner", "Владелец"), show(detail, "_ownerid_value")],
                      [
                        t("Regarding", "Связано с"),
                        show(detail, "_regardingobjectid_value"),
                      ],
                      [t("Started", "Начало"), date(detail.startedon)],
                      [t("Completed", "Окончание"), date(detail.completedon)],
                      [t("Error code", "Код ошибки"), detail.errorcode],
                    ]) as [string, unknown][]),
              ]}
            />
          </div>
        </div>
      )}
    </>
  );
}
