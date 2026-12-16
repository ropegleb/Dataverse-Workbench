import { guid, type Client, type Row, type Table } from "../types";
import {
  compile,
  key,
  links,
  paged,
  type Catalog,
  type Query,
  type Source,
  type Column,
} from "./query";
import { recordTarget } from "./record";

const supported = new Set([
  "String",
  "Memo",
  "Boolean",
  "Picklist",
  "MultiSelectPicklist",
  "Integer",
  "Double",
  "Decimal",
  "Money",
  "DateTime",
  "Customer",
  "Lookup",
  "Owner",
  "State",
  "Status",
]);

// A filter-only subtree cannot multiply rows outside it. For detail joins the
// referenced attribute must be the target key of a known lookup relationship.
function multiplies(
  source: Source & Pick<Query, "lookups">,
  catalog: Catalog,
): boolean {
  return [...source.links, ...(source.lookups ?? [])].some(
    (l) =>
      !l.exists &&
      !l.exclude &&
      (!!l.via ||
        !catalog[source.name]?.relations.some(
          (r) =>
            r.kind === "N:1" &&
            r.table === l.name &&
            r.from === l.from &&
            r.to === l.to,
        ) ||
        multiplies(l, catalog)),
  );
}

// LayoutXML binds a related column by the link alias and logical field name.
// Attribute aliases from custom FetchXML do not identify a layout cell.
function layoutKey({ name, source }: Column) {
  return source ? source + "." + name : name;
}

export function excelPlan(
  table: Table,
  q: Query | undefined,
  catalog: Catalog,
  stale: boolean,
) {
  const fields: string[] = [];
  const preview: {
    key: string;
    label: string;
    editable: boolean;
    source?: string;
  }[] = [];
  const columns = catalog[table.name]?.fields;
  const sources = q ? links(q) : [];
  for (const c of q?.columns ?? []) {
    const name = layoutKey(c);
    if (fields.includes(name)) continue;
    const source = c.source
      ? sources.find((l) => l.alias === c.source)
      : undefined;
    const field = catalog[source?.name ?? table.name]?.fields.find(
      (f) => f.name === c.name,
    );
    fields.push(name);
    preview.push({
      key: name,
      label: field?.label || c.name,
      source: c.source,
      editable:
        !c.source &&
        c.name !== table.key &&
        !!field?.editable &&
        supported.has(field.type),
    });
  }
  const reason = stale
    ? "EXCEL_STALE"
    : !q || q.name !== table.name
      ? "EXCEL_QUERY"
      : q.aggregate
        ? "EXCEL_SUMMARY"
        : table.external || !table.objectType
          ? "EXCEL_TABLE"
          : !columns
            ? "EXCEL_META"
            : multiplies(q, catalog)
              ? "EXCEL_JOIN"
              : q.distinct &&
                  !q.columns.some((c) => !c.source && c.name === table.key)
                ? "EXCEL_DISTINCT"
                : !fields.length
                  ? "EXCEL_FIELDS"
                  : "";
  return { reason, fields, preview };
}

export function excelQuery(
  table: Table,
  q: Query,
  fields: string[],
  ids?: string[],
): Query {
  const columns: Column[] = fields.map((field) => {
    const parts = field.split(".");
    return parts.length === 2
      ? { source: parts[0], name: parts[1] }
      : { name: field };
  });
  if (!fields.includes(table.key)) columns.push({ name: table.key });
  const orders = q.orders.flatMap((o) => {
    const column = q.columns.find((c) => key(c) === o.key);
    const k = column ? layoutKey(column) : o.key;
    return k !== table.key && fields.includes(k)
      ? [{ key: k, desc: o.desc }]
      : [];
  });
  // Constrain page/selection within the original query. Preserve related
  // fields, outer joins and post-join conditions even with a root OR filter.
  const filter = ids
    ? {
        logic: "and" as const,
        items: [
          ...(q.filter.items.length ? [q.filter] : []),
          { field: table.key, op: "in", values: ids },
        ],
      }
    : q.filter;
  return {
    ...q,
    columns,
    filter,
    orders: [...orders, { key: table.key, desc: false }],
    distinct: false,
    lookups: fields.length ? q.lookups : [],
  };
}

export async function prepareExcel(
  client: Client,
  table: Table,
  q: Query,
  fields: string[],
  rows: Row[] | undefined,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  if (!client.exportExcel) throw Error("EXCEL_UNAVAILABLE");
  const ids = new Set<string>();
  const add = (id: unknown) => {
    if (typeof id !== "string" || !guid.test(id)) throw Error("EXCEL_ID");
    const normalized = id.toLowerCase();
    if (ids.has(normalized)) throw Error("EXCEL_DUPLICATE");
    ids.add(normalized);
    if (ids.size > 50000) throw Error("EXCEL_SIZE");
  };
  if (rows) {
    for (const row of rows)
      add(recordTarget(client.env.origin, table, q, row)?.id);
  } else {
    // Check the entire filtered key set independently. A truncated workbook
    // or an export using the view defaults must never be offered as complete.
    const xml = compile(excelQuery(table, q, []));
    let cookie: string | undefined;
    for (let page = 1; ; page++) {
      const data = await client.read(
        table,
        paged(xml, table, page, 1000, cookie),
        signal,
      );
      signal.throwIfAborted();
      for (const row of data.rows) add(row[table.key]);
      progress(ids.size);
      if (!data.more && (data.total ?? 0) <= ids.size) break;
      if (!data.rows.length) throw Error("EXCEL_CHANGED");
      cookie = data.cookie;
    }
  }
  if (!ids.size) throw Error("EXCEL_CHANGED");
  signal.throwIfAborted();
  const expected = [...ids];
  const query = excelQuery(table, q, fields, rows ? expected : undefined);
  const file = await client.exportExcel(table, compile(query), fields, signal);
  signal.throwIfAborted();
  return { file, expected, fieldCount: fields.length };
}

export function excelMessage(
  code: string,
  t: (en: string, ru: string) => string,
) {
  const messages: Record<string, string> = {
    EXCEL_STALE: t(
      "Run the changed query before exporting.",
      "Запрос изменён. Повторите поиск перед экспортом.",
    ),
    EXCEL_QUERY: t(
      "Use a detail query that opens in Filters.",
      "Используйте запрос, который открывается на вкладке «Фильтры».",
    ),
    EXCEL_SUMMARY: t(
      "Switch from Summaries to Individual rows and run the search again.",
      "В разделе «Столбцы» выберите «Отдельные записи» вместо итогов и повторите поиск.",
    ),
    EXCEL_TABLE: t(
      "Excel import is unavailable for this table.",
      "Импорт Excel недоступен для этой таблицы.",
    ),
    EXCEL_META: t(
      "Refresh table metadata and try again.",
      "Обновите метаданные таблицы и повторите попытку.",
    ),
    EXCEL_JOIN: t(
      "This join can repeat records. Choose Matches (filter only) or No matches, or remove the detail join, then run the search again.",
      "Связь может повторять записи. Выберите «Есть совпадение · только фильтр» или «Нет совпадений». Если нужны все записи, удалите эту связь. Затем повторите поиск.",
    ),
    EXCEL_DISTINCT: t(
      "Turn off Remove duplicates or include the primary ID and run again.",
      "Отключите «Убрать повторы» или добавьте ID основной записи и повторите поиск.",
    ),
    EXCEL_FIELDS: t(
      "Choose at least one column and run again.",
      "Выберите хотя бы один столбец и повторите поиск.",
    ),
    EXCEL_VIEW: t(
      "No accessible active view for this table. Check view permissions.",
      "Нет доступного активного представления таблицы. Проверьте права на представления.",
    ),
    EXCEL_ID: t(
      "Include the primary ID in Columns and run again.",
      "Добавьте ID основной записи в «Столбцы» и повторите поиск.",
    ),
    EXCEL_DUPLICATE: t(
      "The same ID occurs more than once. Check the relationships and run again.",
      "Один ID встречается несколько раз. Проверьте связи и повторите поиск.",
    ),
    EXCEL_CHANGED: t(
      "The exported IDs differ from the requested records. Run again or narrow the search.",
      "Состав записей в файле отличается от запроса. Повторите поиск или уточните фильтры.",
    ),
    EXCEL_RESPONSE: t(
      "Dynamics returned no Excel file. Check whether Excel export is available in this environment.",
      "Dynamics не вернула файл Excel. Проверьте доступность экспорта в этой среде.",
    ),
    EXCEL_FILE: t(
      "The response could not be read as an XLSX file. Retry the export.",
      "Ответ Dynamics не удалось прочитать как XLSX. Повторите выгрузку.",
    ),
    EXCEL_LAYOUT: t(
      "Could not identify the data sheet. Try a static export directly from Dynamics.",
      "Не удалось определить лист с записями. Попробуйте экспорт статического листа из Dynamics.",
    ),
    EXCEL_HIDDEN: t(
      "The workbook lacks hidden columns A–C. Use standard export for viewing only.",
      "В книге нет трёх скрытых столбцов A–C. Для просмотра данных выберите обычный экспорт.",
    ),
    EXCEL_SERVICE: t(
      "A record ID, checksum or modification date is missing. Run the search again.",
      "В столбцах A–C отсутствует ID записи, контрольная сумма или дата изменения. Повторите поиск.",
    ),
    EXCEL_COLUMNS: t(
      "Dynamics returned no visible column headers. Check the selected fields or use standard export.",
      "В файле Dynamics нет видимых заголовков полей. Проверьте выбранные поля или используйте обычный экспорт.",
    ),
    EXCEL_STRINGS: t(
      "Excel text values are missing from the workbook. Retry the export.",
      "В книге отсутствуют текстовые значения ячеек. Повторите выгрузку.",
    ),
    EXCEL_FORMULA: t(
      "The workbook contains formulas. Use standard export for viewing only.",
      "В файле обнаружены формулы. Для просмотра данных выберите обычный экспорт.",
    ),
    EXCEL_SIZE: t(
      "Narrow the search. The limit is 50,000 records and 8 MB per workbook.",
      "Уточните фильтры. Лимит — 50 000 записей и 8 МБ на файл.",
    ),
    "403": t(
      "Check your Export to Excel privilege in Dynamics.",
      "Проверьте право на экспорт в Excel в Dynamics.",
    ),
    "429": t(
      "Rate limit reached. Try again later.",
      "Превышен лимит запросов. Повторите позже.",
    ),
    URL_LIMIT: t(
      "Shorten the filters or export a page.",
      "Сократите фильтры или выгрузите одну страницу.",
    ),
    "400": t(
      "Dynamics rejected this export. Check the selected fields and filters.",
      "Dynamics отклонила экспорт. Проверьте выбранные поля и фильтры.",
    ),
  };
  return (
    messages[code] ||
    t(
      "Dynamics could not generate the workbook. ExportToExcel may be unavailable in this environment.",
      "Dynamics не удалось создать файл. В этой среде может быть недоступен ExportToExcel.",
    )
  );
}
