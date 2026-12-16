import {
  formatted,
  guid,
  identifier,
  target,
  type Field,
  type Row,
} from "../types";

const navigation = "@Microsoft.Dynamics.CRM.associatednavigationproperty";
const annotations = [
  [formatted, "Formatted"],
  [target, "LogicalName"],
  [navigation, "NavigationProperty"],
];
export type Property = {
  key: string;
  value: string | null;
  field?: Field;
  lookup?: { name: string; id: string };
};
export function properties(fields: Field[], row: Row) {
  const result: Property[] = [];
  const names = new Map(fields.map((f) => [f.name, f]));
  const keys = new Set(Object.keys(row).filter((k) => identifier.test(k)));
  for (const f of fields) {
    if (!keys.has("_" + f.name + "_value")) keys.add(f.name);
  }
  for (const key of Array.from(keys).sort()) {
    const field =
      names.get(key) || names.get(/^_(.+)_value$/.exec(key)?.[1] || "");
    const raw = Object.hasOwn(row, key) ? row[key] : null;
    const value =
      raw == null
        ? null
        : typeof raw === "object"
          ? JSON.stringify(raw)
          : String(raw);
    const entity = row[key + target];
    const lookup =
      typeof entity === "string" &&
      identifier.test(entity) &&
      value &&
      guid.test(value)
        ? { name: entity, id: value }
        : undefined;
    result.push({ key, field, value, lookup });
    for (const [suffix, label] of annotations) {
      if (row[key + suffix] != null)
        result.push({
          key: key + "_" + label,
          field,
          value: String(row[key + suffix]),
        });
    }
  }
  return result;
}
export function rawValue(row: Row, name: string) {
  return Object.hasOwn(row, name) ? row[name] : row["_" + name + "_value"];
}
export function selected(raw: unknown) {
  return new Set(
    String(typeof raw === "boolean" ? Number(raw) : (raw ?? ""))
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}
