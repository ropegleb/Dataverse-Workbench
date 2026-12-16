import { formatted, guid, identifier, type Client, type Row } from "../types";
import { supported } from "../bridge";

export type JournalQuery = {
  kind: "traces" | "jobs";
  term: string;
  entity: string;
  message: string;
  status: string;
  since: string;
  limit: number;
};
type Query =
  | JournalQuery
  | { kind: "environment" | "version" }
  | { kind: "search"; term: string }
  | {
      kind: "person" | "roles" | "teams" | "privileges" | "settings";
      id: string;
    }
  | { kind: "access"; id: string; set: string; record: string }
  | { kind: "timezone"; code: number };
const userFields =
  "systemuserid,fullname,domainname,internalemailaddress,isdisabled,azureactivedirectoryobjectid";
const jobFields =
  "asyncoperationid,name,operationtype,statuscode,createdon,primaryentitytype,messagename,correlationid,startedon,completedon,friendlymessage,message,errorcode,_ownerid_value,_regardingobjectid_value";
const traceFields =
  "plugintracelogid,typename,createdon,primaryentity,messagename,correlationid,mode,depth,performanceexecutionduration,messageblock,exceptiondetails,requestid,pluginstepid";
const literal = (term: string) =>
  "'" + term.trim().slice(0, 140).replaceAll("'", "''") + "'";
function id(value: string) {
  if (!guid.test(value)) throw Error("ID");
  return value;
}
export function normalizeId(value: string) {
  const text = value.trim();
  const link = URL.canParse(text) ? new URL(text) : null;
  return (link ? link.searchParams.get("id") || "" : text)
    .replace(/^\{|\}$/g, "")
    .toLowerCase();
}
export function apiPath(q: Query) {
  switch (q.kind) {
    case "environment":
      return "RetrieveCurrentOrganization(AccessType=Microsoft.Dynamics.CRM.EndpointAccessType'Default')";
    case "version":
      return "RetrieveVersion()";
    case "timezone":
      if (!Number.isSafeInteger(q.code)) throw Error("ID");
      return (
        "timezonedefinitions?$select=standardname,userinterfacename&$filter=timezonecode%20eq%20" +
        q.code
      );
    case "settings":
      return (
        "usersettingscollection(" +
        id(q.id) +
        ")?$select=uilanguageid,localeid,timezonecode"
      );
    case "search": {
      const term = q.term.trim(),
        key = normalizeId(term);
      const where = guid.test(key)
        ? "systemuserid eq " + key
        : term
          ? ["fullname", "domainname", "internalemailaddress"]
              .map((k) => "contains(" + k + "," + literal(term) + ")")
              .join(" or ")
          : "isdisabled eq false";
      return (
        "systemusers?$select=" +
        userFields +
        "&$top=30&$orderby=fullname&$filter=" +
        encodeURIComponent(where)
      );
    }
    case "person":
      return (
        "systemusers(" +
        id(q.id) +
        ")?$select=" +
        userFields +
        ",jobtitle,accessmode,_businessunitid_value,_parentsystemuserid_value"
      );
    case "roles":
      return (
        "systemusers(" +
        id(q.id) +
        ")/systemuserroles_association?$select=roleid,name,_businessunitid_value"
      );
    case "teams":
      return (
        "systemusers(" +
        id(q.id) +
        ")/teammembership_association?$select=teamid,name,teamtype,_businessunitid_value"
      );
    case "privileges":
      return (
        "systemusers(" +
        id(q.id) +
        ")/Microsoft.Dynamics.CRM.RetrieveUserPrivileges()"
      );
    case "access": {
      if (!identifier.test(q.set)) throw Error("ID");
      const target = { "@odata.id": q.set + "(" + id(q.record) + ")" };
      return (
        "systemusers(" +
        id(q.id) +
        ")/Microsoft.Dynamics.CRM.RetrievePrincipalAccess(Target=@target)?@target=" +
        encodeURIComponent(JSON.stringify(target))
      );
    }
    case "jobs":
    case "traces": {
      const trace = q.kind === "traces";
      const filter: string[] = [];
      const term = q.term.trim(),
        key = normalizeId(term);
      if (term)
        filter.push(
          guid.test(key)
            ? "correlationid eq " + key
            : "contains(" +
                (trace ? "typename" : "name") +
                "," +
                literal(term) +
                ")",
        );
      if (q.entity.trim())
        filter.push(
          (trace ? "primaryentity" : "primaryentitytype") +
            " eq " +
            literal(q.entity),
        );
      if (q.message.trim()) filter.push("messagename eq " + literal(q.message));
      if (q.since)
        filter.push("createdon ge " + new Date(q.since).toISOString());
      if (trace && q.status === "errors")
        filter.push("exceptiondetails ne null");
      if (!trace && /^(0|10|20|21|22|30|31|32)$/.test(q.status))
        filter.push("statuscode eq " + q.status);
      if (!Number.isInteger(q.limit) || q.limit < 1 || q.limit > 500)
        throw Error("LIMIT");
      return (
        (trace
          ? "plugintracelogs?$select=" + traceFields
          : "asyncoperations?$select=" + jobFields) +
        "&$orderby=createdon%20desc&$top=" +
        q.limit +
        (filter.length
          ? "&$filter=" + encodeURIComponent(filter.join(" and "))
          : "")
      );
    }
  }
}
// Only the bundled isolated inspector issues these fixed read operations.
export async function read(
  client: Client,
  q: Query,
  signal: AbortSignal,
): Promise<Row> {
  signal.throwIfAborted();
  if (
    !supported(location.href) ||
    location.origin !== client.env.origin ||
    window.top !== window
  )
    throw Error("DISCONNECTED");
  const path = apiPath(q);
  const url = new URL("/api/data/v9.2/" + path, client.env.origin);
  await client.verify();
  signal.throwIfAborted();
  const collection = q.kind === "roles" || q.kind === "teams";
  const fetchPage = async (target: URL) => {
    const r = await fetch(target, {
      signal,
      method: "GET",
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "OData-Version": "4.0",
        "If-None-Match": "null",
        Prefer:
          'odata.include-annotations="OData.Community.Display.V1.FormattedValue,Microsoft.Dynamics.CRM.lookuplogicalname"',
      },
    });
    if (!r.ok) throw Error(String(r.status));
    if (!r.headers.get("content-type")?.includes("json")) throw Error("401");
    return (await r.json()) as Row;
  };
  const result = await fetchPage(url);
  let next = result["@odata.nextLink"];
  const visited = new Set<string>();
  while (collection && typeof next === "string" && next) {
    const page = new URL(next, url);
    if (
      page.origin !== url.origin ||
      page.pathname !== url.pathname ||
      visited.has(page.href) ||
      visited.size >= 30
    )
      throw Error("LIMIT");
    visited.add(page.href);
    const chunk = await fetchPage(page);
    result.value = [...rows(result), ...rows(chunk)];
    next = chunk["@odata.nextLink"];
  }
  await client.verify();
  signal.throwIfAborted();
  return result;
}
export function rows(data: Row): Row[] {
  if (!Array.isArray(data.value)) throw Error("INVALID");
  return data.value;
}
export function show(row: Row, key: string) {
  return String(row[key + formatted] ?? row[key] ?? "");
}
export const rights = [
  ["ReadAccess", 1, "Read", "Чтение"],
  ["WriteAccess", 2, "Write", "Изменение"],
  ["AppendAccess", 4, "Append", "Добавление к другой записи"],
  ["AppendToAccess", 16, "Append To", "Присоединение к этой записи"],
  ["DeleteAccess", 65536, "Delete", "Удаление"],
  ["AssignAccess", 524288, "Assign", "Назначение"],
  ["ShareAccess", 262144, "Share", "Общий доступ"],
  ["CreateAccess", 32, "Create", "Создание"],
] as const;
export function parseRights(value: unknown) {
  if (
    typeof value === "number" ||
    (typeof value === "string" && /^\d+$/.test(value))
  ) {
    if (
      !Number.isSafeInteger(Number(value)) ||
      Number(value) < 0 ||
      Number(value) > 2147483647
    )
      throw Error("INVALID");
    return new Set(
      rights
        .filter(([, bit]) => (Number(value) & bit) !== 0)
        .map(([k]) => String(k)),
    );
  }
  if (typeof value !== "string" || !value.trim()) throw Error("INVALID");
  const names = value.split(",").map((s) => s.trim());
  if (
    names.some((name) => name !== "None" && !rights.some(([k]) => name === k))
  )
    throw Error("INVALID");
  return new Set(names);
}
export type Diff = {
  key: string;
  label: string;
  left: string;
  right: string;
  different: boolean;
};
export function compareEntries(
  left: Map<string, string>,
  right: Map<string, string>,
): Diff[] {
  return Array.from(new Set([...left.keys(), ...right.keys()]))
    .sort()
    .map((key) => ({
      key,
      label: key,
      left: left.get(key) ?? "",
      right: right.get(key) ?? "",
      different: left.get(key) !== right.get(key),
    }));
}
