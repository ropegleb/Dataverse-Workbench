import { strToU8, zipSync } from "fflate";
import { formatted, target, type Mode, type Row } from "../types";
import { esc } from "./query";
export function cell(row: Row, k: string) {
  const p = k in row ? k : "_" + k + "_value";
  const raw = row[p],
    label = row[p + formatted],
    type = row[p + target];
  return {
    raw: raw ?? null,
    text: String(label ?? raw ?? ""),
    type: type ? String(type) : "",
    detail: (type ? type + " · " : "") + String(raw ?? ""),
  };
}
export const protect = (s: string) =>
  /^[\s\u0000-\u001f]*[=@+-]|^[\t\r\n]/.test(s) ? "'" + s : s;
export function project(rows: Row[], keys: string[], mode: Mode) {
  return rows.map((r) =>
    Object.fromEntries(
      keys.flatMap((k) => {
        const c = cell(r, k);
        const values: [string, unknown][] = [];
        if (mode !== "formatted") values.push([k, c.raw]);
        if (mode !== "raw")
          values.push([mode === "formatted" ? k : k + ".formatted", c.text]);
        if (c.type && mode !== "formatted")
          values.push([k + ".target", c.type]);
        return values;
      }),
    ),
  );
}
function letter(i: number): string {
  return (
    (i >= 26 ? letter(Math.floor(i / 26) - 1) : "") +
    String.fromCharCode(65 + (i % 26))
  );
}
export function serialize(rows: Row[], format: string) {
  if (format === "json") return strToU8(JSON.stringify(rows, null, 2));
  const headers = [...new Set(rows.flatMap(Object.keys))];
  const matrix = [headers, ...rows.map((r) => headers.map((h) => r[h] ?? ""))];
  if (format === "csv")
    return strToU8(
      "\uFEFF" +
        matrix
          .map((r) =>
            r
              .map((v) => '"' + protect(String(v)).replaceAll('"', '""') + '"')
              .join(","),
          )
          .join("\r\n"),
    );
  if (headers.length > 16384) throw Error("XLSX columns");
  const data = matrix
    .map(
      (r, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        r
          .map((v, j) => {
            const ref = letter(j) + (i + 1);
            if (typeof v === "number" && Math.abs(v) < 1e15)
              return '<c r="' + ref + '"><v>' + v + "</v></c>";
            const s = String(v);
            if (s.length > 32767) throw Error("XLSX cell > 32767");
            return (
              '<c r="' +
              ref +
              '" t="inlineStr"><is><t xml:space="preserve">' +
              esc(s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "�")) +
              "</t></is></c>"
            );
          })
          .join("") +
        "</row>",
    )
    .join("");
  const ns = "http://schemas.openxmlformats.org/";
  const main = ns + "spreadsheetml/2006/main";
  const rel = ns + "officeDocument/2006/relationships";
  const relationship = (kind: string, path: string) =>
    strToU8(
      '<Relationships xmlns="' +
        ns +
        'package/2006/relationships"><Relationship Id="rId1" Type="' +
        rel +
        "/" +
        kind +
        '" Target="' +
        path +
        '"/></Relationships>',
    );
  return zipSync({
    "[Content_Types].xml": strToU8(
      '<Types xmlns="' +
        ns +
        'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    ),
    "_rels/.rels": relationship("officeDocument", "xl/workbook.xml"),
    "xl/workbook.xml": strToU8(
      '<workbook xmlns="' +
        main +
        '" xmlns:r="' +
        rel +
        '"><sheets><sheet name="Results" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    "xl/_rels/workbook.xml.rels": relationship(
      "worksheet",
      "worksheets/sheet1.xml",
    ),
    "xl/worksheets/sheet1.xml": strToU8(
      '<worksheet xmlns="' +
        main +
        '"><sheetData>' +
        data +
        "</sheetData></worksheet>",
    ),
  });
}
export function download(file: string, bytes: Uint8Array | string) {
  const url = URL.createObjectURL(
    new Blob([typeof bytes === "string" ? bytes : new Uint8Array(bytes)]),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
