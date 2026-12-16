import { formatted, target, type Field, type Row } from "../types";
import type { Diff } from "./api";
export function compareFields(fields: Field[], left: Row, right: Row): Diff[] {
  function describe(row: Row, name: string) {
    const key = Object.hasOwn(row, name) ? name : "_" + name + "_value";
    const raw = row[key] ?? null;
    const type = row[key + target];
    const display = row[key + formatted];
    const value =
      typeof raw === "object" && raw !== null
        ? JSON.stringify(raw)
        : raw === null
          ? "[NULL]"
          : raw === ""
            ? '""'
            : String(raw);
    const text = [
      display != null && String(display) !== value ? String(display) : "",
      type ? String(type) : "",
      value,
    ]
      .filter(Boolean)
      .join(" · ");
    return { text, identity: JSON.stringify([raw, type ?? null]) };
  }
  return fields.map((f) => {
    const a = describe(left, f.name),
      b = describe(right, f.name);
    return {
      key: f.name,
      label: f.label,
      left: a.text,
      right: b.text,
      different: a.identity !== b.identity,
    };
  });
}
