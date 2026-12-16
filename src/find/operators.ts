import { lookupType, numeric } from "../types";

// FetchXML tokens and Web API query function names are not symmetrical.
type Labels = [string, string];
type FunctionSpec = [string, ...Labels];
const calendar: Record<string, FunctionSpec> = {
  today: ["Today", "Today", "Сегодня"],
  tomorrow: ["Tomorrow", "Tomorrow", "Завтра"],
  yesterday: ["Yesterday", "Yesterday", "Вчера"],
  "last-seven-days": ["Last7Days", "Last 7 days", "Последние 7 дней"],
  "next-seven-days": ["Next7Days", "Next 7 days", "Следующие 7 дней"],
};
const quantities: Record<string, FunctionSpec> = {};
const units = [
  ["minute", "минута", "минут"],
  ["hour", "час", "часов"],
  ["day", "день", "дней"],
  ["week", "неделя", "недель"],
  ["month", "месяц", "месяцев"],
  ["year", "год", "лет"],
  ["fiscal-period", "финансовый период", "финансовых периодов"],
  ["fiscal-year", "финансовый год", "финансовых лет"],
] as const;
for (const [unit, ru, plural] of units) {
  const noun = unit.replace("-", " ");
  const token = unit
    .split("-")
    .map((x) => x[0].toUpperCase() + x.slice(1))
    .join("");
  if (!unit.startsWith("fiscal"))
    quantities["olderthan-x-" + unit + "s"] = [
      "OlderThanX" + token + "s",
      "Older than X " + noun + "s",
      "Старше X " + plural,
    ];
  if (unit === "minute") continue;
  for (const direction of ["Last", "Next"]) {
    const last = direction === "Last";
    quantities[direction.toLowerCase() + "-x-" + unit + "s"] = [
      direction + "X" + token + "s",
      direction + " X " + noun + "s",
      (last ? "Последние X " : "Следующие X ") + plural,
    ];
  }
  if (unit === "hour" || unit === "day") continue;
  for (const [prefix, male, female] of [
    ["Last", "Прошлый", "Прошлая"],
    ["This", "Текущий", "Текущая"],
    ["Next", "Следующий", "Следующая"],
  ]) {
    calendar[prefix.toLowerCase() + "-" + unit] = [
      prefix + token,
      prefix + " " + noun,
      (unit === "week" ? female : male) + " " + ru,
    ];
  }
}
const fiscal: Record<string, FunctionSpec> = {
  "in-fiscal-period": [
    "InFiscalPeriod",
    "In fiscal period",
    "Финансовый период",
  ],
  "in-fiscal-year": ["InFiscalYear", "In fiscal year", "Финансовый год"],
};
const pairs: Record<string, FunctionSpec> = {
  "in-fiscal-period-and-year": [
    "InFiscalPeriodAndYear",
    "In fiscal period and year",
    "В периоде и году",
  ],
  "in-or-after-fiscal-period-and-year": [
    "InOrAfterFiscalPeriodAndYear",
    "In or after fiscal period and year",
    "С периода и года",
  ],
  "in-or-before-fiscal-period-and-year": [
    "InOrBeforeFiscalPeriodAndYear",
    "In or before fiscal period and year",
    "До периода и года включительно",
  ],
};
const identity: Record<string, FunctionSpec> = {
  "eq-userid": ["EqualUserId", "Current user", "Текущий пользователь"],
  "ne-userid": [
    "NotEqualUserId",
    "Not current user",
    "Не текущий пользователь",
  ],
  "eq-userteams": ["EqualUserTeams", "My teams", "Мои команды"],
  "eq-useroruserteams": [
    "EqualUserOrUserTeams",
    "Me or my teams",
    "Я или мои команды",
  ],
  "eq-useroruserhierarchy": [
    "EqualUserOrUserHierarchy",
    "Me or my reports",
    "Я или мои подчинённые",
  ],
  "eq-useroruserhierarchyandteams": [
    "EqualUserOrUserHierarchyAndTeams",
    "Me, my reports or our teams",
    "Я, подчинённые или наши команды",
  ],
  "eq-businessid": ["EqualBusinessId", "My business unit", "Моё подразделение"],
  "ne-businessid": [
    "NotEqualBusinessId",
    "Other business unit",
    "Другое подразделение",
  ],
};
const hierarchy: Record<string, FunctionSpec> = {
  above: ["Above", "Above in hierarchy", "Выше в иерархии"],
  "eq-or-above": ["AboveOrEqual", "Equal or above", "Совпадает или выше"],
  under: ["Under", "Under in hierarchy", "Ниже в иерархии"],
  "eq-or-under": ["UnderOrEqual", "Equal or below", "Совпадает или ниже"],
  "not-under": ["NotUnder", "Not below", "Не ниже в иерархии"],
};
export const queryFunctions: Record<string, FunctionSpec> = {
  ...calendar,
  ...quantities,
  ...fiscal,
  ...pairs,
  ...identity,
  ...hierarchy,
  "eq-userlanguage": ["EqualUserLanguage", "My language", "Мой язык"],
  on: ["On", "On", "В дату"],
  "on-or-before": ["OnOrBefore", "On or before", "Не позднее"],
  "on-or-after": ["OnOrAfter", "On or after", "Не ранее"],
  between: ["Between", "Between", "Между"],
  "not-between": ["NotBetween", "Outside range", "Вне диапазона"],
  in: ["In", "In list", "В списке"],
  "not-in": ["NotIn", "Not in list", "Не в списке"],
  "contain-values": ["ContainValues", "Contains values", "Содержит значения"],
  "not-contain-values": [
    "DoesNotContainValues",
    "Excludes values",
    "Не содержит значения",
  ],
};
export const fiscalPairs = Object.keys(pairs);
export const relative = [
  ...Object.keys(quantities),
  ...Object.keys(fiscal),
  ...fiscalPairs,
];
export const none = [
  "null",
  "not-null",
  "eq-userlanguage",
  ...Object.keys(identity),
  ...Object.keys(calendar),
];
export const multi = [
  "in",
  "not-in",
  "between",
  "not-between",
  "contain-values",
  "not-contain-values",
  ...fiscalPairs,
];
const comparisons = ["gt", "lt", "ge", "le"];
export function ops(type: string) {
  let list = ["eq", "ne"];
  if (type === "DateTime")
    list.push(
      "on",
      "on-or-before",
      "on-or-after",
      ...comparisons,
      "between",
      "not-between",
      ...Object.keys(calendar),
      ...relative,
    );
  else if (numeric(type)) {
    list.push(...comparisons, "between", "not-between", "in", "not-in");
    if (type === "Integer") list.push("eq-userlanguage");
  } else if (type === "MultiSelectPicklist")
    list = ["contain-values", "not-contain-values"];
  else if (lookupType(type) || type === "Uniqueidentifier")
    list.push(
      ...Object.keys(identity),
      "in",
      "not-in",
      ...Object.keys(hierarchy),
    );
  else if (["String", "Memo", "EntityName"].includes(type))
    list.push(
      "like",
      "not-like",
      "begins-with",
      "not-begin-with",
      "ends-with",
      "not-end-with",
      "in",
      "not-in",
      ...comparisons,
    );
  else if (type !== "Boolean") list.push("in", "not-in");
  return [...list, "null", "not-null"];
}
const labels: Record<string, Labels> = {
  eq: ["Equals", "Равно"],
  ne: ["Does not equal", "Не равно"],
  gt: ["Greater than", "Больше"],
  lt: ["Less than", "Меньше"],
  ge: ["Greater or equal", "Больше или равно"],
  le: ["Less or equal", "Меньше или равно"],
  "not-null": ["Contains data", "Содержит данные"],
  null: ["No data", "Нет данных"],
  "ends-with": ["Ends with", "Заканчивается на"],
  "not-end-with": ["Does not end with", "Не заканчивается на"],
  "begins-with": ["Starts with", "Начинается с"],
  "not-begin-with": ["Does not start with", "Не начинается с"],
  like: ["Like (%)", "По шаблону (%)"],
  "not-like": ["Not like (%)", "Не по шаблону (%)"],
};
export function operatorLabels(op: string): Labels {
  const spec = queryFunctions[op];
  return spec ? [spec[1], spec[2]] : labels[op] || [op, op];
}
