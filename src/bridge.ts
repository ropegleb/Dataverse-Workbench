import {
  guid,
  identifier,
  scope,
  type Env,
  type Client,
  type Row,
  type Lang,
  type Meta,
  type Field,
  type Relation,
  type Page,
} from "./types";
export function supported(url: string) {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      !u.port &&
      !u.username &&
      !u.password &&
      /^[a-z0-9-]+\.crm\d*\.(dynamics\.com|dynamics\.cn|microsoftdynamics\.us|appsplatform\.us)$/i.test(
        u.hostname,
      ) &&
      u.pathname.toLowerCase() === "/main.aspx"
    );
  } catch {
    return false;
  }
}
// Only extension modules can construct requests. There is no incoming message listener.
type Request =
  | { op: "identity" | "tables" }
  | { op: "fields" | "links" | "savedqueries" | "userqueries"; name: string }
  | { op: "rows"; set: string; xml: string };
// Chrome serializes this function into the isolated top frame. Keep it self-contained.
export async function isolated(env: Env, request: Request, id: string) {
  const context = globalThis as typeof globalThis & {
    workbenchRequests?: Map<string, AbortController>;
  };
  const active = (context.workbenchRequests ??= new Map());
  const controller = new AbortController();
  active.set(id, controller);
  const signal = controller.signal;
  async function get(path: string) {
    const url = location.origin + "/api/data/v9.2/" + path;
    if (url.length > 32768) throw Error("URL_LIMIT");
    for (let n = 0; ; n++) {
      signal.throwIfAborted();
      const response = await fetch(url, {
        signal,
        credentials: "same-origin",
        redirect: "manual",
        headers: {
          Accept: "application/json",
          "OData-Version": "4.0",
          Prefer: 'odata.include-annotations="*"',
        },
      });
      if (response.type === "opaqueredirect" || response.status === 401)
        throw Error("401");
      if ([429, 502, 503, 504].includes(response.status) && n < 3) {
        const retry = response.headers.get("Retry-After");
        const delay = retry
          ? isNaN(+retry)
            ? Date.parse(retry) - Date.now()
            : +retry * 1000
          : 1000 * 2 ** n;
        if (delay > 60000 || !Number.isFinite(delay))
          throw Error(String(response.status));
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, delay);
          signal.addEventListener(
            "abort",
            () => {
              clearTimeout(timer);
              reject(Error("Canceled"));
            },
            { once: true },
          );
        });
        continue;
      }
      if (!response.ok) throw Error(String(response.status));
      if (!response.headers.get("content-type")?.includes("json"))
        throw Error("401");
      return JSON.parse(
        await response.text(),
        (_key: string, value: unknown, context?: { source?: string }) =>
          typeof value === "number" &&
          Number.isInteger(value) &&
          !Number.isSafeInteger(value) &&
          context?.source
            ? context.source
            : value,
      );
    }
  }
  try {
    if (
      window !== window.top ||
      location.origin !== env.origin ||
      location.pathname.toLowerCase() !== "/main.aspx"
    )
      throw Error("DISCONNECTED");
    const who = await get("WhoAmI");
    if (
      !who.OrganizationId ||
      !who.UserId ||
      (env.org && (who.OrganizationId !== env.org || who.UserId !== env.user))
    )
      throw Error("DISCONNECTED");
    if (request.op === "identity") return { data: who };
    const safe = (s: string) => {
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(s)) throw Error("Invalid name");
      return s;
    };
    let path: string;
    switch (request.op) {
      case "tables":
        path =
          "EntityDefinitions?$select=LogicalName,DisplayName,SchemaName,EntitySetName,PrimaryIdAttribute,PrimaryNameAttribute";
        break;
      case "links":
        path =
          "EntityDefinitions(LogicalName='" +
          safe(request.name) +
          "')?$select=LogicalName&$expand=OneToManyRelationships,ManyToOneRelationships,ManyToManyRelationships";
        break;
      case "fields": {
        const base =
          "EntityDefinitions(LogicalName='" +
          safe(request.name) +
          "')/Attributes";
        const all = await get(
          base +
            "?$select=LogicalName,DisplayName,AttributeType,AttributeTypeName,IsValidForRead",
        );
        const details: Record<string, Row> = {};
        for (const kind of [
          "Lookup",
          "DateTime",
          "Picklist",
          "MultiSelectPicklist",
          "State",
          "Status",
          "Boolean",
        ]) {
          if (
            !all.value.some(
              (a: Row) =>
                a.AttributeType === kind ||
                (kind === "Lookup" &&
                  ["Owner", "Customer"].includes(String(a.AttributeType))) ||
                (kind === "MultiSelectPicklist" &&
                  a.AttributeType === "Virtual"),
            )
          )
            continue;
          const extra =
            kind === "Lookup"
              ? ",Targets"
              : kind === "DateTime"
                ? ",DateTimeBehavior,Format"
                : "&$expand=OptionSet";
          const part = await get(
            base +
              "/Microsoft.Dynamics.CRM." +
              kind +
              "AttributeMetadata?$select=LogicalName" +
              extra,
          );
          for (const a of part.value) details[a.LogicalName] = a;
        }
        return {
          data: {
            value: all.value.map((a: { LogicalName: string }) => ({
              ...a,
              ...details[a.LogicalName],
            })),
          },
        };
      }
      case "savedqueries":
      case "userqueries":
        path =
          request.op +
          "?$select=name,fetchxml&$filter=statecode eq 0 and querytype eq 0 and returnedtypecode eq '" +
          safe(request.name) +
          "'";
        break;
      case "rows":
        if (
          typeof request.xml !== "string" ||
          !/^<fetch[\s>]/.test(request.xml.trim()) ||
          /<!/i.test(request.xml)
        )
          throw Error("Invalid XML");
        path =
          safe(request.set) + "?fetchXml=" + encodeURIComponent(request.xml);
        break;
      default:
        throw Error("Invalid operation");
    }
    const data = await get(path);
    if (request.op === "rows") {
      const after = await get("WhoAmI");
      if (after.OrganizationId !== env.org || after.UserId !== env.user)
        throw Error("DISCONNECTED");
    }
    return { data };
  } catch (e) {
    return { error: String((e as Error).message) };
  } finally {
    active.delete(id);
  }
}
async function call(env: Env, request: Request, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const tab = await chrome.tabs.get(env.tab).catch(() => null);
  if (
    !tab?.url ||
    !supported(tab.url) ||
    new URL(tab.url).origin !== env.origin
  )
    throw Error("DISCONNECTED");
  const target = { tabId: env.tab, frameIds: [0] };
  const id = crypto.randomUUID();
  const abort = () => {
    void chrome.scripting
      .executeScript({
        target,
        func: (key: string) =>
          (
            globalThis as { workbenchRequests?: Map<string, AbortController> }
          ).workbenchRequests
            ?.get(key)
            ?.abort(),
        args: [id],
      })
      .catch(() => {});
  };
  signal?.throwIfAborted();
  signal?.addEventListener("abort", abort);
  try {
    const [r] = await chrome.scripting
      .executeScript({
        target,
        world: "ISOLATED",
        func: isolated,
        args: [env, request, id],
      })
      .catch(() => []);
    signal?.throwIfAborted();
    if (!r || r.frameId !== 0 || !r.result) throw Error("DISCONNECTED");
    if (r.result.error) throw Error(r.result.error);
    return r.result.data;
  } finally {
    signal?.removeEventListener("abort", abort);
  }
}
export async function probe(tab: chrome.tabs.Tab): Promise<Env> {
  if (!tab.id || !tab.url || !supported(tab.url)) throw Error("DISCONNECTED");
  const env = {
    tab: tab.id,
    origin: new URL(tab.url).origin,
    user: "",
    org: "",
  };
  const who = await call(env, { op: "identity" });
  if (!guid.test(who.OrganizationId) || !guid.test(who.UserId))
    throw Error("DISCONNECTED");
  return { ...env, user: who.UserId, org: who.OrganizationId };
}
type Label = {
  LocalizedLabels?: { LanguageCode: number; Label: string }[];
  UserLocalizedLabel?: { Label: string };
};
type Option = { Value: number; Label: Label };
type Definition = {
  LogicalName: string;
  DisplayName: Label;
  SchemaName: string;
  EntitySetName: string;
  PrimaryIdAttribute: string;
  PrimaryNameAttribute: string;
  AttributeType: string;
  AttributeTypeName?: { Value: string };
  IsValidForRead: boolean;
  Targets?: string[];
  DateTimeBehavior?: { Value: string };
  Format?: string;
  OptionSet?: { Options?: Option[]; TrueOption: Option; FalseOption: Option };
};
const label = (l: Label, lang: Lang) =>
  l?.LocalizedLabels?.find(
    (x) => x.LanguageCode === (lang === "ru" ? 1049 : 1033),
  )?.Label || l?.UserLocalizedLabel?.Label;
export function page(data: Record<string, unknown>): Page {
  const prefix = "@Microsoft.Dynamics.CRM.";
  const total = Number(data[prefix + "totalrecordcount"] ?? -1);
  const wrapper = String(data[prefix + "fetchxmlpagingcookie"] || "");
  const raw = /pagingcookie=['"]([^'"]+)/i.exec(wrapper)?.[1];
  const cookie = raw ? decodeURIComponent(decodeURIComponent(raw)) : undefined;
  return {
    rows: data.value as Row[],
    cookie,
    more: Boolean(
      cookie ||
      String(data[prefix + "morerecords"]) === "true" ||
      data["@odata.nextLink"],
    ),
    total: total < 0 ? undefined : total,
    limited: Boolean(data[prefix + "totalrecordcountlimitexceeded"]),
  };
}
export function connect(env: Env): Client {
  const cache = new Map<string, { until: number; value: Promise<unknown> }>();
  function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    key = scope(env) + key;
    const hit = cache.get(key);
    if (hit && hit.until > Date.now()) return hit.value as Promise<T>;
    const value = load().catch((e) => {
      cache.delete(key);
      throw e;
    });
    cache.set(key, { until: Date.now() + 900000, value });
    return value;
  }
  return {
    env,
    verify: async () => {
      await call(env, { op: "identity" });
    },
    clear: () => cache.clear(),
    tables: (lang) =>
      cached(lang, async () => {
        const data = await call(env, { op: "tables" });
        return (data.value as Definition[])
          .filter(
            (a) =>
              a.EntitySetName &&
              a.PrimaryIdAttribute &&
              identifier.test(a.EntitySetName),
          )
          .map((a) => ({
            name: a.LogicalName,
            label: label(a.DisplayName, lang) || a.LogicalName,
            key: a.PrimaryIdAttribute,
            primary: a.PrimaryNameAttribute || a.PrimaryIdAttribute,
            schema: a.SchemaName,
            set: a.EntitySetName,
          }))
          .sort((a, b) => a.label.localeCompare(b.label, lang));
      }),
    meta: (name, lang) =>
      cached(lang + name, async (): Promise<Meta> => {
        const [data, links] = await Promise.all([
          call(env, { op: "fields", name }),
          call(env, { op: "links", name }),
        ]);
        const fields = (data.value as Definition[])
          .filter((a) => a.IsValidForRead !== false)
          .map((a): Field => {
            const options = a.OptionSet?.Options ?? [
              a.OptionSet?.FalseOption,
              a.OptionSet?.TrueOption,
            ];
            return {
              name: a.LogicalName,
              label: label(a.DisplayName, lang) || a.LogicalName,
              type:
                a.AttributeTypeName?.Value === "MultiSelectPicklistType"
                  ? "MultiSelectPicklist"
                  : a.AttributeType,
              behavior: a.DateTimeBehavior?.Value || a.Format,
              targets: a.Targets,
              options: options
                .filter((o): o is Option => !!o)
                .map((o) => [
                  String(o.Value),
                  label(o.Label, lang) || String(o.Value),
                ]),
            };
          })
          .sort((a, b) => a.label.localeCompare(b.label, lang));
        const relations: Relation[] = [];
        for (const r of links.ManyToOneRelationships)
          relations.push({
            name: r.SchemaName,
            kind: "N:1",
            table: r.ReferencedEntity,
            from: r.ReferencedAttribute,
            to: r.ReferencingAttribute,
          });
        for (const r of links.OneToManyRelationships)
          relations.push({
            name: r.SchemaName,
            kind: "1:N",
            table: r.ReferencingEntity,
            from: r.ReferencingAttribute,
            to: r.ReferencedAttribute,
          });
        for (const r of links.ManyToManyRelationships) {
          const first = r.Entity1LogicalName === name;
          relations.push({
            name: r.SchemaName,
            kind: "N:N",
            table: first ? r.Entity2LogicalName : r.Entity1LogicalName,
            from: "",
            to: "",
            via: {
              table: r.IntersectEntityName,
              left: first
                ? r.Entity1IntersectAttribute
                : r.Entity2IntersectAttribute,
              right: first
                ? r.Entity2IntersectAttribute
                : r.Entity1IntersectAttribute,
            },
          });
        }
        return { fields, relations };
      }),
    views: async (name) =>
      (
        await Promise.all(
          (["savedqueries", "userqueries"] as const).map(async (op) => {
            const data = await call(env, { op, name }).catch((e) => {
              if (e.message === "403") return { value: [] };
              throw e;
            });
            return data.value
              .filter((v: Row) => v.fetchxml)
              .map((v: Row) => ({
                name: (op === "savedqueries" ? "◆ " : "● ") + v.name,
                xml: v.fetchxml,
              }));
          }),
        )
      ).flat(),
    read: async (t, xml, signal) =>
      page(await call(env, { op: "rows", set: t.set, xml }, signal)),
    lookup: async (t, term) => {
      const value = term.replace(/[^\p{L}\p{N} .@-]/gu, "");
      if (!value) return [];
      const xml =
        '<fetch top="15"><entity name="' +
        t.name +
        '"><attribute name="' +
        t.key +
        '"/><attribute name="' +
        t.primary +
        '"/><filter><condition attribute="' +
        t.primary +
        '" operator="begins-with" value="' +
        value +
        '"/></filter></entity></fetch>';
      return (await call(env, { op: "rows", set: t.set, xml })).value.map(
        (r: Row) => [r[t.key], r[t.primary]],
      );
    },
  };
}
