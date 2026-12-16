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
  type Table,
  type Acting,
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
export const currentUserPath =
  "systemusers?$select=systemuserid&$filter=Microsoft.Dynamics.CRM.EqualUserId(PropertyName=%27systemuserid%27)";
export type CallerHeader = "CallerObjectId" | "MSCRMCallerID";
type Request =
  | { op: "identity"; whoOnly?: boolean }
  | { op: "tables" }
  | { op: "users"; term: string }
  | { op: "record"; set: string; id: string }
  | { op: "fields" | "links" | "savedqueries" | "userqueries"; name: string }
  | { op: "excel"; table: Table; fields: string[]; xml: string }
  | { op: "rows"; set: string; xml: string };
// Chrome serializes this function into the isolated top frame. Keep it self-contained.
export async function isolated(
  env: Env,
  request: Request,
  id: string,
  userPath?: string,
) {
  const context = globalThis as typeof globalThis & {
    workbenchRequests?: Map<string, AbortController>;
  };
  const active = (context.workbenchRequests ??= new Map());
  const controller = new AbortController();
  active.set(id, controller);
  const signal = controller.signal;
  async function requestJson(path: string, excel?: Record<string, unknown>) {
    if (excel && path !== "ExportToExcel") throw Error("Invalid operation");
    const url = location.origin + "/api/data/v9.2/" + path;
    if (url.length > 32768) throw Error("URL_LIMIT");
    for (let n = 0; ; n++) {
      signal.throwIfAborted();
      const response = await fetch(url, {
        cache: "no-store",
        ...(excel ? { method: "POST", body: JSON.stringify(excel) } : {}),
        signal,
        credentials: "same-origin",
        redirect: "manual",
        headers: {
          Accept: "application/json",
          ...(path === "WhoAmI" || path === userPath
            ? { "If-None-Match": "null" }
            : {}),
          ...(excel
            ? { "Content-Type": "application/json; charset=utf-8" }
            : {}),
          "OData-Version": "4.0",
          Prefer: 'odata.include-annotations="*"',
        },
      });
      // Return only allowlisted diagnostics. Server messages may contain user
      // names, identifiers, internal endpoints and details about privileges.
      if (
        env.acting &&
        request.op === "identity" &&
        !env.org &&
        !response.ok &&
        response.status &&
        ![429, 502, 503, 504].includes(response.status)
      ) {
        const body = await response.json().catch(() => null);
        const code = String(body?.error?.code ?? "");
        const message = String(body?.error?.message ?? "");
        const requestId =
          response.headers.get("x-ms-service-request-id") ||
          response.headers.get("req_id") ||
          "";
        const reason =
          /prvActOnBehalfOfAnotherUser|missing.+Act on Behalf of Another User/i.test(
            message,
          )
            ? "PRIVILEGE"
            : /disabled user|user is disabled|user has been disabled/i.test(
                  message,
                )
              ? "DISABLED"
              : response.status === 400 &&
                  /CallerObjectId/i.test(message) &&
                  /not supported|unsupported|unrecognized|unknown header/i.test(
                    message,
                  )
                ? "HEADER"
                : "HTTP";
        throw Error(
          [
            reason,
            response.status,
            /^0x[0-9a-f]{8}$/i.test(code) ? code : "",
            /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestId)
              ? requestId
              : "",
          ].join("|"),
        );
      }
      if (response.type === "opaqueredirect" || response.status === 401)
        throw Error("401");
      if (
        [429, 502, 503, 504].includes(response.status) &&
        n < 3 &&
        (!excel || response.status === 429)
      ) {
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
    async function identity() {
      const who = await requestJson("WhoAmI");
      const actor = env.acting;
      // Some integrations can return the signed-in owner for WhoAmI. Only
      // accept an alternative identity proven by Dataverse's current-user filter.
      if (
        actor &&
        !(request.op === "identity" && request.whoOnly) &&
        actor.origin === env.origin &&
        actor.org === who.OrganizationId &&
        who.UserId?.toLowerCase() === actor.owner.toLowerCase()
      ) {
        if (!userPath) throw Error("DISCONNECTED");
        const answer = await requestJson(userPath);
        const effective =
          answer?.value?.length === 1 ? answer.value[0]?.systemuserid : null;
        if (typeof effective !== "string") throw Error("NO_IDENTITY");
        if (effective.toLowerCase() === actor.id.toLowerCase())
          return { ...who, UserId: actor.id };
        if (effective.toLowerCase() !== actor.owner.toLowerCase())
          throw Error("WRONG_USER");
      }
      return who;
    }
    const who = await identity();
    if (
      !who.OrganizationId ||
      !who.UserId ||
      (env.org && (who.OrganizationId !== env.org || who.UserId !== env.user))
    )
      throw Error("DISCONNECTED");
    if (request.op === "identity") return { data: who };
    const checkId = (v: string) => {
      if (
        typeof v !== "string" ||
        !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(v)
      )
        throw Error("Invalid ID");
      return v;
    };
    const safe = (s: string) => {
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(s)) throw Error("Invalid name");
      return s;
    };
    let path: string;
    let excel: Record<string, unknown> | undefined;
    switch (request.op) {
      case "record":
        path = safe(request.set) + "(" + checkId(request.id) + ")";
        break;
      case "users": {
        const term = request.term.trim().slice(0, 100).replaceAll("'", "''");
        const filter =
          "isdisabled eq false and azureactivedirectoryobjectid ne null and applicationid eq null" +
          (term
            ? " and (contains(fullname,'" +
              term +
              "') or contains(internalemailaddress,'" +
              term +
              "') or contains(domainname,'" +
              term +
              "'))"
            : "");
        path =
          "systemusers?$select=systemuserid,fullname,internalemailaddress,domainname,azureactivedirectoryobjectid&$top=30&$orderby=fullname&$filter=" +
          encodeURIComponent(filter);
        break;
      }
      case "tables":
        path =
          "EntityDefinitions?$select=LogicalName,DisplayName,SchemaName,EntitySetName,PrimaryIdAttribute,PrimaryNameAttribute,ObjectTypeCode,TableType,DataProviderId" +
          (env.record
            ? "&$filter=" +
              encodeURIComponent(
                "LogicalName eq '" + safe(env.record.name) + "'",
              )
            : "");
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
        const all = await requestJson(
          base +
            "?$select=LogicalName,DisplayName,AttributeType,AttributeTypeName,IsValidForRead,IsValidForUpdate,SourceType,AttributeOf",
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
                : kind === "Picklist" || kind === "MultiSelectPicklist"
                  ? "&$expand=OptionSet,GlobalOptionSet"
                  : "&$expand=OptionSet";
          const part = await requestJson(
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
      case "excel": {
        // Dynamics requires a real view reference even for a custom FetchXML query.
        const { table, fields, xml } = request;
        const name = safe(table.name);
        if (
          !Number.isInteger(table.objectType) ||
          !fields.length ||
          !/^<fetch[\s>]/.test(xml) ||
          /<!/i.test(xml) ||
          !xml.includes('<entity name="' + name + '">')
        )
          throw Error("EXCEL_QUERY");
        const cells = fields
          .map((field) => {
            const parts = field.split(".");
            if (parts.length > 2) throw Error("Invalid name");
            const name = parts.map(safe).join(".");
            return (
              '<cell name="' +
              name +
              '" width="180"' +
              (parts.length === 2 ? ' disableSorting="1"' : "") +
              " />"
            );
          })
          .join("");
        const layout =
          '<grid name="resultset" object="' +
          table.objectType +
          '" jump="' +
          safe(table.primary) +
          '" select="1" icon="1" preview="1"><row name="result" id="' +
          safe(table.key) +
          '">' +
          cells +
          "</row></grid>";
        let view;
        for (const [kind, set] of [
          ["savedquery", "savedqueries"],
          ["userquery", "userqueries"],
        ]) {
          const key = kind + "id";
          const result = await requestJson(
            set +
              "?$select=" +
              key +
              "&$top=1&$filter=statecode eq 0 and querytype eq 0 and returnedtypecode eq '" +
              name +
              "'",
          ).catch((error) => {
            if (error.message === "403" && kind === "savedquery")
              return { value: [] };
            throw error;
          });
          const id = result.value?.[0]?.[key];
          if (
            typeof id === "string" &&
            /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)
          ) {
            view = {
              "@odata.type": "Microsoft.Dynamics.CRM." + kind,
              [key]: id,
            };
            break;
          }
        }
        if (!view) throw Error("EXCEL_VIEW");
        path = "ExportToExcel";
        excel = {
          View: view,
          FetchXml: xml,
          LayoutXml: layout,
          QueryApi: "",
          QueryParameters: {
            Arguments: { Count: 0, IsReadOnly: true, Keys: [], Values: [] },
          },
        };
        break;
      }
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
    const data = await requestJson(path, excel);
    if (
      request.op === "rows" ||
      request.op === "excel" ||
      request.op === "users" ||
      request.op === "record"
    ) {
      const after = await identity();
      if (after.OrganizationId !== env.org || after.UserId !== env.user)
        throw Error("DISCONNECTED");
    }
    if (excel) {
      const file = data?.ExcelFile ?? data?.value?.ExcelFile ?? data?.value;
      if (typeof file !== "string" || !file) throw Error("EXCEL_RESPONSE");
      const encoded = file.replace(/\s/g, "");
      if (encoded.length > 11184812) throw Error("EXCEL_SIZE");
      return { data: encoded };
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
  // The in-page inspector already runs in the extension's isolated top frame.
  if (
    typeof location !== "undefined" &&
    location.protocol === "https:" &&
    !chrome.tabs?.get
  ) {
    if (
      !supported(location.href) ||
      location.origin !== env.origin ||
      !["identity", "tables", "fields", "record", "rows"].includes(request.op)
    )
      throw Error("DISCONNECTED");
    const key = crypto.randomUUID();
    const cancel = () =>
      (
        globalThis as { workbenchRequests?: Map<string, AbortController> }
      ).workbenchRequests
        ?.get(key)
        ?.abort();
    signal?.addEventListener("abort", cancel);
    try {
      const result = await isolated(env, request, key, currentUserPath);
      signal?.throwIfAborted();
      if (result.error) throw Error(result.error);
      return result.data;
    } finally {
      signal?.removeEventListener("abort", cancel);
    }
  }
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
        args: [env, request, id, currentUserPath],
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
export async function probe(
  tab: chrome.tabs.Tab,
  acting?: Acting,
  whoOnly = false,
): Promise<Env> {
  if (!tab.id || !tab.url || !supported(tab.url)) throw Error("DISCONNECTED");
  const env = {
    tab: tab.id,
    acting,
    origin: new URL(tab.url).origin,
    user: "",
    org: "",
  };
  const who = await call(env, { op: "identity", whoOnly });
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
  ObjectTypeCode?: number;
  TableType?: string;
  DataProviderId?: string;
  AttributeType: string;
  AttributeTypeName?: { Value: string };
  IsValidForRead: boolean;
  IsValidForUpdate?: boolean;
  SourceType?: number;
  AttributeOf?: string;
  Targets?: string[];
  DateTimeBehavior?: { Value: string };
  Format?: string;
  OptionSet?: { Options?: Option[]; TrueOption: Option; FalseOption: Option };
  GlobalOptionSet?: { Options?: Option[] };
};
const label = (l: Label, lang: Lang) =>
  l?.LocalizedLabels?.find(
    (x) => x.LanguageCode === (lang === "ru" ? 1049 : 1033),
  )?.Label ||
  l?.UserLocalizedLabel?.Label ||
  l?.LocalizedLabels?.find((x) => x.Label)?.Label;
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
    record: async (t, id, signal) => {
      const data = await call(env, { op: "record", set: t.set, id }, signal);
      if (data[t.key]?.toLowerCase() !== id.toLowerCase())
        throw Error("DISCONNECTED");
      return data;
    },
    users: async (term, signal) => {
      const data = await call(env, { op: "users", term }, signal);
      return (data.value as Row[]).flatMap((r) => {
        const id = String(r.systemuserid),
          objectId = String(r.azureactivedirectoryobjectid);
        if (
          !guid.test(id) ||
          !guid.test(objectId) ||
          id.toLowerCase() === env.user.toLowerCase()
        )
          return [];
        return [
          {
            id,
            objectId,
            name: String(r.fullname || r.domainname || id),
            email: String(r.internalemailaddress || r.domainname || ""),
          },
        ];
      });
    },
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
            objectType: a.ObjectTypeCode,
            external:
              !!a.DataProviderId || a.TableType?.toLowerCase() === "elastic",
            schema: a.SchemaName,
            set: a.EntitySetName,
          }))
          .sort((a, b) => a.label.localeCompare(b.label, lang));
      }),
    meta: (name, lang) =>
      cached(lang + name, async (): Promise<Meta> => {
        const [data, links] = await Promise.all([
          call(env, { op: "fields", name }),
          env.record
            ? {
                ManyToOneRelationships: [],
                OneToManyRelationships: [],
                ManyToManyRelationships: [],
              }
            : call(env, { op: "links", name }),
        ]);
        const fields = (data.value as Definition[])
          .filter((a) => a.IsValidForRead !== false)
          .map((a): Field => {
            const options = new Map<string, string>();
            for (const o of [
              ...(a.GlobalOptionSet?.Options ?? []),
              ...(a.OptionSet?.Options ?? []),
              a.OptionSet?.FalseOption,
              a.OptionSet?.TrueOption,
            ]) {
              if (o?.Value == null) continue;
              const code = String(o.Value);
              options.set(
                code,
                label(o.Label, lang) || options.get(code) || code,
              );
            }
            return {
              name: a.LogicalName,
              editable:
                a.IsValidForUpdate === true && !a.SourceType && !a.AttributeOf,
              label: label(a.DisplayName, lang) || a.LogicalName,
              type:
                a.AttributeTypeName?.Value === "MultiSelectPicklistType"
                  ? "MultiSelectPicklist"
                  : a.AttributeType,
              behavior: a.DateTimeBehavior?.Value || a.Format,
              targets: a.Targets,
              options: [...options],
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
    exportExcel: (table, xml, fields, signal) =>
      call(env, { op: "excel", table, xml, fields }, signal),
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
