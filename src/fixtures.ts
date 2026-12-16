import {
  formatted,
  target,
  type Client,
  type Field,
  type Row,
  type Lang,
  type Table,
} from "./types";
import { compile, fresh, type Query, type Group } from "./find/query";
export const account: Table = {
  name: "account",
  label: "Accounts",
  key: "accountid",
  set: "accounts",
  primary: "name",
  schema: "Account",
};
export const contact: Table = {
  name: "contact",
  label: "Contacts",
  key: "contactid",
  set: "contacts",
  primary: "fullname",
  schema: "Contact",
};
export const user: Table = {
  name: "systemuser",
  label: "Users",
  key: "systemuserid",
  set: "systemusers",
  primary: "fullname",
  schema: "SystemUser",
};
const fields: [string, string, string, string][] = [
  ["name", "Account name", "Название организации", "String"],
  ["statecode", "Status", "Состояние", "State"],
  ["createdon", "Created on", "Дата создания", "DateTime"],
  ["ownerid", "Owner", "Ответственный сотрудник", "Owner"],
  ["revenue", "Annual revenue", "Годовая выручка", "Money"],
  ["address1_city", "City", "Адрес 1. Город", "String"],
  ["telephone1", "Main phone", "Основной телефон", "String"],
  ["statuscode", "Status reason", "Причина состояния", "Status"],
  ["accountid", "Account ID", "Идентификатор организации", "Uniqueidentifier"],
  ["donotemail", "Do not email", "Не отправлять почту", "Boolean"],
  ["numberofemployees", "Employees", "Количество сотрудников", "Integer"],
];
export function attributes(t: Table, lang: Lang): Field[] {
  const items =
    t === account
      ? fields
      : [
          [t.primary, "Full name", "Полное имя", "String"],
          [t.key, "ID", "Идентификатор", "Uniqueidentifier"],
          ["emailaddress1", "Email", "Электронная почта", "String"],
          ["parentcustomerid", "Company", "Организация", "Customer"],
        ];
  const ru = lang === "ru";
  return items.map(([name, en, ruLabel, type]) => ({
    name,
    type,
    label: ru ? ruLabel : en,
    targets: type === "Owner" ? ["systemuser"] : undefined,
    behavior: type === "DateTime" ? "UserLocal" : undefined,
    options:
      type === "State"
        ? [
            ["0", ru ? "Активно" : "Active"],
            ["1", ru ? "Неактивно" : "Inactive"],
          ]
        : type === "Boolean"
          ? [
              ["0", "No"],
              ["1", "Yes"],
            ]
          : type === "Status"
            ? [
                ["1", "Active"],
                ["2", "Inactive"],
              ]
            : undefined,
  }));
}
export const example: Query = {
  ...fresh(account),
  columns: [
    "name",
    "address1_city",
    "revenue",
    "ownerid",
    "createdon",
    "statecode",
  ].map((name) => ({ name })),
  filter: {
    logic: "and",
    items: [
      { field: "statecode", op: "eq", values: ["0"] },
      { field: "createdon", op: "last-x-days", values: ["30"] },
      { field: "revenue", op: "gt", values: ["100000"] },
    ],
  },
  orders: [{ key: "name", desc: false }],
};
export const id = (i: number) =>
  "00000000-1234-4333-8888-" + String(i).padStart(12, "0");
const names = [
  "Alpine Studio",
  "Aster & Co.",
  "Atlas Works",
  "Beacon Labs",
  "Birch Systems",
  "Bluewater Group",
  "Brightline",
  "Cedar & Finch",
  "Cloudmark",
  "Cobalt Digital",
  "Crescent Foods",
  "Delta Partners",
  "Eastside Supply",
  "Evergreen Health",
  "Fieldstone",
  "Foxglove Design",
  "Greenleaf",
  "Harbor Logistics",
  "Horizon Media",
  "Juniper Works",
  "Kestrel Capital",
  "Lakeview Group",
  "Maple Research",
  "Meridian",
  "Northstar",
  "Oakridge",
  "Opal Labs",
  "Pioneer",
  "Quartz Design",
  "Redwood",
  "Silverline",
  "Summit",
  "Timberline",
  "Union Software",
  "Vertex",
  "Westgate",
];
const owners = [
  "Maya Chen",
  "Alex Morgan",
  "Elena Cruz",
  "Daniel Kim",
  "Sofia Rossi",
];
export function records(t: Table) {
  return Array.from({ length: t === user ? 5 : 108 }, (_, i): Row => {
    const owner = i % 5,
      city = [
        "Seattle",
        "London",
        "Amsterdam",
        "Austin",
        "Toronto",
        "Berlin",
        "Paris",
      ][i % 7];
    const revenue = 124500 + (((i + 9) * 192700) % 2100000),
      date = new Date(Date.UTC(2026, 11, 16 - (i % 26), 10, 30));
    const status = i % 8 === 7 ? 1 : 0;
    if (t !== account)
      return {
        [t.key]: id(i + 1),
        fullname: owners[owner],
        emailaddress1: "contact" + i + "@example.com",
        parentcustomerid: id(i + 1),
      };
    return {
      accountid: id(i + 1),
      name:
        names[i % names.length] +
        ["", " Europe", " Pacific"][Math.floor(i / names.length)],
      address1_city: city,
      telephone1: "+1 555 010 " + (1000 + i),
      revenue,
      ["revenue" + formatted]: "$" + revenue.toLocaleString("en-US"),
      createdon: date.toISOString(),
      ["createdon" + formatted]: date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }),
      _ownerid_value: id(owner + 1),
      ["_ownerid_value" + formatted]: owners[owner],
      ["_ownerid_value" + target]: "systemuser",
      statecode: status,
      ["statecode" + formatted]: status ? "Inactive" : "Active",
      statuscode: status + 1,
      donotemail: !!status,
      numberofemployees: 42 + i,
    };
  });
}
export const views = [
  {
    name: "Active accounts",
    xml: compile({
      ...example,
      filter: { logic: "and", items: example.filter.items.slice(0, 1) },
    }),
  },
  { name: "Recent accounts", xml: compile(example) },
];
export const relation = {
  name: "account_contacts",
  kind: "1:N",
  table: "contact",
  from: "parentcustomerid",
  to: "accountid",
};
export function simulate(t: Table, q: Query, index: number, size: number) {
  function matches(g: Group, row: Row): boolean {
    const tests = g.items.map((x) => {
      if ("items" in x) return matches(x, row);
      const v = String(row[x.field] ?? row["_" + x.field + "_value"] ?? ""),
        a = x.values[0];
      switch (x.op) {
        case "eq":
          return v === a;
        case "ne":
          return v !== a;
        case "gt":
          return +v > +a;
        case "lt":
          return +v < +a;
        case "ends-with":
          return v.endsWith(a);
        case "begins-with":
          return v.startsWith(a);
        case "null":
          return !v;
        case "not-null":
          return !!v;
        case "in":
          return x.values.includes(v);
        case "last-x-days":
          return Date.parse(v) >= Date.UTC(2026, 11, 16 - Number(a));
        default:
          return true;
      }
    });
    return (
      !tests.length ||
      (g.logic === "and" ? tests.every(Boolean) : tests.some(Boolean))
    );
  }
  let rows = records(t).filter((r) => matches(q.filter, r));
  for (const link of q.links) {
    const contacts = records(contact);
    rows = rows.flatMap((r, i) => {
      const child = contacts[i];
      if (!matches(link.filter, child)) return link.outer ? [r] : [];
      return [
        {
          ...r,
          ...Object.fromEntries(
            Object.entries(child).map(([k, v]) => [link.alias + "." + k, v]),
          ),
        },
      ];
    });
  }
  if (q.aggregate) {
    const by = q.columns.find((c) => c.fn === "group");
    const groups = new Map<string, Row[]>();
    for (const row of rows) {
      const k = by ? String(row[by.name] ?? row["_" + by.name + "_value"]) : "";
      groups.set(k, [...(groups.get(k) || []), row]);
    }
    rows = Array.from(groups, ([k, rs]) =>
      Object.fromEntries(
        q.columns.map((c) => [c.alias, c.fn === "group" ? k : rs.length]),
      ),
    );
  }
  for (const o of [...q.orders].reverse())
    rows.sort(
      (a, b) =>
        String(a[o.key]).localeCompare(String(b[o.key]), "en", {
          numeric: true,
        }) * (o.desc ? -1 : 1),
    );
  return {
    rows: rows.slice((index - 1) * size, index * size),
    more: index * size < rows.length,
    total: rows.length,
  };
}
export async function demo(): Promise<Client> {
  const { parse } = await import("./find/query");
  return {
    env: {
      origin: "https://northwind.example",
      tab: 1,
      user: id(1),
      org: id(2),
    },
    verify: async () => {},
    clear: () => {},
    tables: async (lang) =>
      [account, contact, user].map((t, i) => ({
        ...t,
        label:
          lang === "ru"
            ? ["Организации", "Контакты", "Пользователи"][i]
            : t.label,
      })),
    meta: async (n, l) => ({
      fields: attributes(
        [account, contact, user].find((t) => t.name === n)!,
        l,
      ),
      relations: n === "account" ? [relation] : [],
    }),
    views: async (n) => (n === "account" ? views : []),
    lookup: async () => owners.map((n, i) => [id(i + 1), n]),
    read: async (t, xml, signal) => {
      await new Promise((r) => setTimeout(r, 150));
      signal.throwIfAborted();
      const x = parse(
        xml.replace(/ (page|count|returntotalrecordcount)="[^"]+"/g, ""),
      );
      return simulate(
        [account, contact, user].find((a) => a.name === t.name)!,
        x.q || fresh(t),
        Number(/ page="(\d+)"/.exec(xml)?.[1] || 1),
        Number(/ count="(\d+)"/.exec(xml)?.[1] || 25),
      );
    },
  };
}
