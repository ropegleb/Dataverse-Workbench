import { guid, type Row, type Table } from "../types";
import { key, type Query } from "./query";

export function recordTarget(
  origin: string,
  table: Table,
  q: Query | undefined,
  row: Row,
) {
  if (!q || q.aggregate || q.name !== table.name) return;
  const projected = q.columns.find((c) => !c.source && c.name === table.key);
  // Ordinary FetchXML results may include the primary key implicitly. An alias
  // or a distinct projection can invalidate that assumption.
  if (
    !projected &&
    (q.distinct || q.columns.some((c) => c.alias === table.key))
  )
    return;
  const id = row[projected ? key(projected) : table.key];
  if (typeof id !== "string" || !guid.test(id)) return;
  const href =
    origin +
    "/main.aspx?pagetype=entityrecord&etn=" +
    encodeURIComponent(table.name) +
    "&id=" +
    id;
  return { id, href };
}
