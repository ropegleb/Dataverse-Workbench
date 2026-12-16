import { useState, useEffect } from "react";
import {
  ArrowClockwise20Regular,
  Dismiss20Regular,
} from "@fluentui/react-icons";
import { guid, type Client, type Lang, type Row } from "../types";
import { adminTools, needsRecord, type AdminId } from "./tools";
import { read, show } from "./api";
import {
  Copy,
  AdminContext,
  Facts,
  Notice,
  useAdmin,
  useLoad,
  toPerson,
  type Person,
} from "./common";
import { Journal } from "./Journal";
import { Users } from "./Users";
import { Access, CompareRecords } from "./Records";

function Environment() {
  const { client, t } = useAdmin();
  const { env } = client;
  const appId =
    new URL(location.href).searchParams.get("appid") || env.record?.app || "";
  const { data, error } = useLoad("env", async (signal) => {
    const [details, person, settings] = await Promise.allSettled([
      read(client, { kind: "environment" }, signal),
      read(client, { kind: "person", id: env.user }, signal),
      read(client, { kind: "settings", id: env.user }, signal),
    ]);
    const detail: Row =
      details.status === "fulfilled" ? (details.value.Detail as Row) || {} : {};
    const profile = person.status === "fulfilled" ? person.value : {};
    const prefs = settings.status === "fulfilled" ? settings.value : {};
    const version =
      detail.OrganizationVersion ||
      (await read(client, { kind: "version" }, signal)
        .then((r) => r.Version)
        .catch(() => ""));
    const tz = prefs.timezonecode;
    const zone =
      typeof tz === "number"
        ? await read(client, { kind: "timezone", code: tz }, signal)
            .then((r) => (r.value as Row[])[0]?.userinterfacename)
            .catch(() => "")
        : "";
    await client.verify();
    return {
      detail,
      profile,
      prefs,
      version,
      zone: zone || tz,
      partial: [details, person, settings].some((r) => r.status === "rejected"),
    };
  });
  if (!data) return <Notice error={error} />;
  const { detail: d, profile: u, prefs: p } = data;
  return (
    <div className="ad-scroll">
      <div className="ad-hero">
        <div>
          <small>{t("Current environment", "Текущая среда")}</small>
          <h2>{String(d.FriendlyName || location.hostname)}</h2>
          <code>{env.origin}</code>
          <Copy value={env.origin} />
        </div>
        <b>Dataverse {String(data.version || "")}</b>
      </div>
      {data.partial && (
        <Notice>
          {t(
            "Some environment or user settings are unavailable.",
            "Некоторые сведения о среде или пользователе недоступны.",
          )}
        </Notice>
      )}
      <div className="ad-cards">
        <section>
          <h3>{t("Organization", "Организация")}</h3>
          <Facts
            items={[
              [t("Unique name", "Уникальное имя"), d.UniqueName],
              ["Environment ID", d.EnvironmentId],
              ["Organization ID", env.org],
              ["Tenant ID", d.TenantId],
              [t("Region", "Регион"), d.Geo],
              ["App ID", appId],
              ["Web API", env.origin + "/api/data/v9.2/"],
            ]}
          />
        </section>
        <section>
          <h3>{t("Current user", "Текущий пользователь")}</h3>
          <Facts
            items={[
              [t("Name", "Имя"), show(u, "fullname")],
              ["User ID", env.user],
              ["Microsoft Entra ID", u.azureactivedirectoryobjectid],
              [
                t("Business unit", "Подразделение"),
                show(u, "_businessunitid_value"),
              ],
              [
                t("UI language (LCID)", "Язык интерфейса (LCID)"),
                p.uilanguageid,
              ],
              [t("Locale", "Локаль"), p.localeid],
              [t("Time zone", "Часовой пояс"), data.zone],
            ]}
          />
        </section>
      </div>
    </div>
  );
}
export default function Admin({
  client,
  lang,
  initial,
  close,
}: {
  client: Client;
  lang: Lang;
  initial: AdminId;
  close: () => void;
}) {
  const t = (a: string, b: string) => (lang === "ru" ? b : a);
  const [tool, choose] = useState(initial),
    [version, refresh] = useState(0),
    [invalid, disconnect] = useState(false);
  const [person, pick] = useState<Person>({
    id: client.env.user,
    name: t("Current user", "Текущий пользователь"),
  });
  const [second, other] = useState<Person>();
  const [correlation, link] = useState("");
  const title = adminTools.find((a) => a.id === tool)![lang];
  useEffect(() => {
    let active = true;
    const verify = () => {
      if (!document.hidden)
        client.verify().catch(() => {
          if (active) disconnect(true);
        });
    };
    document.addEventListener("visibilitychange", verify);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", verify);
    };
  }, [client]);
  useEffect(() => {
    const controller = new AbortController();
    read(client, { kind: "person", id: client.env.user }, controller.signal)
      .then((row) =>
        pick((p) => (p.id === client.env.user ? toPerson(row) : p)),
      )
      .catch(() => {});
    return () => controller.abort();
  }, [client]);
  const record = client.env.record;
  const [recordUser, setRecordUser] = useState(false);
  useEffect(() => {
    if (
      record?.name !== "systemuser" ||
      !guid.test(record.id) ||
      initial !== "user"
    )
      return;
    const c = new AbortController();
    read(client, { kind: "person", id: record.id }, c.signal)
      .then((r) => {
        pick(toPerson(r));
        setRecordUser(true);
      })
      .catch(() => {});
    return () => c.abort();
  }, [client, record, initial]);
  function navigate(id: AdminId, traceId = "") {
    link(traceId);
    choose(id);
  }
  return (
    <AdminContext.Provider value={{ t, client, lang }}>
      <div className="dv-inspect dv-overlay ad-root">
        <div className="dv-bar">
          <strong>Dataverse Workbench</strong>
          <span className="ad-host">{location.hostname}</span>
          <span className="dv-spacer" />
          {client.env.acting && (
            <b>
              {t("Acting as", "От имени")} {client.env.acting.name}
            </b>
          )}
          <button
            className="dv-close"
            aria-label={t("Close", "Закрыть")}
            onClick={close}
          >
            <Dismiss20Regular />
          </button>
        </div>
        <div className="ad-layout">
          <nav>
            <small>{t("Administration", "Администрирование")}</small>
            {adminTools.map(({ id, icon: Icon, en, ru }) => (
              <button
                key={id}
                data-nav={id}
                aria-current={id === tool}
                disabled={needsRecord(id) && !record?.id}
                title={
                  needsRecord(id) && !record?.id
                    ? t("Open a saved record", "Откройте сохранённую запись")
                    : t(en, ru)
                }
                onClick={() => navigate(id)}
              >
                <Icon />
                {t(en, ru)}
              </button>
            ))}
          </nav>
          <div className="ad-pane">
            <div className="ad-title">
              <h1>{title}</h1>
              {needsRecord(tool) && <code>{record?.name}</code>}
              {tool === "user" && recordUser && person.id === record?.id && (
                <small>{t("Open record", "Открытая запись")}</small>
              )}
              <span className="dv-spacer" />
              {tool !== "traces" && tool !== "jobs" && (
                <button
                  title={t("Refresh", "Обновить")}
                  aria-label={t("Refresh", "Обновить")}
                  onClick={() => {
                    client.clear();
                    refresh((x) => x + 1);
                  }}
                >
                  <ArrowClockwise20Regular />
                </button>
              )}
            </div>
            {invalid ? (
              <Notice error="DISCONNECTED" />
            ) : (
              <div className="ad-body" key={tool + version + correlation}>
                {tool === "environment" ? (
                  <Environment />
                ) : tool === "jobs" || tool === "traces" ? (
                  <Journal
                    kind={tool}
                    initial={correlation}
                    navigate={navigate}
                  />
                ) : tool === "compare" ? (
                  <CompareRecords />
                ) : tool === "access" ? (
                  <Access person={person} pick={pick} />
                ) : (
                  <Users
                    compare={tool === "users"}
                    person={person}
                    pick={pick}
                    second={second}
                    other={other}
                    navigate={navigate}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </AdminContext.Provider>
  );
}
