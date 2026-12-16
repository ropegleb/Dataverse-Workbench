import { unzipSync, strFromU8 } from "fflate";
import { SaxesParser } from "saxes";

type Attributes = Record<string, string>;
function invalid(code = "EXCEL_FILE"): never {
  throw Error(code);
}

// Inspect only. Re-serializing the workbook can lose hidden metadata or alter
// values used by Dynamics to calculate row checksums.
function scan(
  data: Uint8Array,
  open: (tag: string, a: Attributes) => void,
  close?: (tag: string) => void,
  text?: (value: string) => void,
) {
  if (!data) invalid("EXCEL_LAYOUT");
  const parser = new SaxesParser();
  const local = (tag: string) => tag.split(":").pop()!;
  parser.on("doctype", () => invalid());
  parser.on("error", () => invalid());
  parser.on("opentag", (tag) => open(local(tag.name), tag.attributes));
  if (close) parser.on("closetag", (tag) => close(local(tag.name)));
  if (text) {
    parser.on("text", text);
    parser.on("cdata", text);
  }
  parser.write(strFromU8(data)).close();
}

function sharedStrings(data?: Uint8Array) {
  const strings: string[] = [];
  if (!data) return strings;
  let value = "",
    capture = false;
  scan(
    data,
    (tag) => {
      if (tag === "si") value = "";
      if (tag === "t") capture = true;
    },
    (tag) => {
      if (tag === "t") capture = false;
      if (tag === "si") strings.push(value);
    },
    (s) => {
      if (capture) value += s;
    },
  );
  return strings;
}

// Open XML producers can choose their own part names and namespace prefixes.
function workbookParts(files: Record<string, Uint8Array>) {
  const visible = new Set<string>();
  scan(files["xl/workbook.xml"], (tag, a) => {
    if (tag !== "sheet" || (a.state && a.state !== "visible")) return;
    const ref = Object.keys(a).find((k) => k.endsWith(":id"));
    if (!ref) invalid("EXCEL_LAYOUT");
    visible.add(a[ref]);
  });
  const sheets: string[] = [];
  let strings = "xl/sharedStrings.xml";
  scan(files["xl/_rels/workbook.xml.rels"], (tag, a) => {
    if (tag !== "Relationship" || a.TargetMode === "External") return;
    const path = (
      a.Target.startsWith("/") ? a.Target.slice(1) : "xl/" + a.Target
    ).replaceAll("/./", "/");
    if (a.Type?.endsWith("/sharedStrings")) strings = path;
    if (visible.has(a.Id) && a.Type?.endsWith("/worksheet")) sheets.push(path);
  });
  if (!sheets.length) invalid("EXCEL_LAYOUT");
  return { sheets, strings };
}

function columnNumber(ref: string) {
  const name = /^([A-Z]+)\d+$/i.exec(ref)?.[1].toUpperCase();
  if (!name) invalid("EXCEL_LAYOUT");
  let index = 0;
  for (const letter of name) index = index * 26 + letter.charCodeAt(0) - 64;
  return index;
}

function checkSheet(data: Uint8Array, strings: string[], expected: string[]) {
  const pending = new Set(expected);
  if (!pending.size || pending.size !== expected.length)
    invalid("EXCEL_DUPLICATE");
  // Column addresses are one-based. A workbook may contain hidden helper
  // columns, sparse positions and more visible fields than the view requests.
  const hidden = new Uint8Array(16385);
  const headers = new Map<number, string>();
  const hasServiceColumns = () => hidden[1] && hidden[2] && hidden[3];
  let col = 0,
    value = "",
    capture = false,
    shared = false,
    inRow = false,
    inCell = false;
  let service: string[] = [];
  let hasData = false,
    header = true;
  scan(
    data,
    (tag, a) => {
      if (tag === "col") {
        const min = Number(a.min),
          max = Number(a.max);
        if (
          !Number.isInteger(min) ||
          !Number.isInteger(max) ||
          min < 1 ||
          max < min ||
          max >= hidden.length
        )
          invalid("EXCEL_LAYOUT");
        const hide =
          a.hidden === "1" || a.hidden === "true" || Number(a.width) === 0;
        hidden.fill(hide ? 1 : 0, min, max + 1);
      }
      if (tag === "row") {
        inRow = true;
        col = 0;
        service = [];
        hasData = false;
      }
      if (tag === "f") invalid("EXCEL_FORMULA");
      if (!inRow || !hasServiceColumns()) return;
      if (tag === "c") {
        // Row and cell references are optional. Explicit addresses still
        // matter for sparse rows with omitted null values.
        col = a.r ? columnNumber(a.r) : col + 1;
        if (col >= hidden.length) invalid("EXCEL_LAYOUT");
        inCell = true;
        value = "";
        shared = a.t === "s";
      }
      if (inCell && (tag === "v" || tag === "t")) capture = true;
    },
    (tag) => {
      if (tag === "v" || tag === "t") capture = false;
      if (tag === "c" && inCell) {
        inCell = false;
        if (col > 3 && hidden[col]) return;
        const cell = shared && value !== "" ? strings[Number(value)] : value;
        if (cell === undefined) invalid("EXCEL_STRINGS");
        if (!cell) return;
        hasData = true;
        if (col <= 3) service[col - 1] = cell.trim();
        else if (header && cell.trim()) headers.set(col, cell.trim());
      }
      if (tag !== "row") return;
      inRow = false;
      if (!hasData) return;
      if (!service[0] || !service[1] || !service[2]) invalid("EXCEL_SERVICE");
      if (header) {
        if (!headers.size) invalid("EXCEL_COLUMNS");
        header = false;
        return;
      }
      const id = service[0]
        .replace(/^\{(.*)\}$/, "$1")
        .toLowerCase()
        .replace(
          /^([a-f\d]{8})([a-f\d]{4})([a-f\d]{4})([a-f\d]{4})([a-f\d]{12})$/,
          "$1-$2-$3-$4-$5",
        );
      if (!pending.delete(id)) invalid("EXCEL_CHANGED");
    },
    (s) => {
      if (capture) value += s;
    },
  );
  if (!hasServiceColumns()) return;
  if (header) invalid("EXCEL_SERVICE");
  if (pending.size) invalid("EXCEL_CHANGED");
  return [...headers.values()];
}

export function checkWorkbook({
  file,
  expected,
}: {
  file: string;
  expected: string[];
}) {
  try {
    const raw = atob(file.replaceAll("-", "+").replaceAll("_", "/"));
    if (raw.length > 8 * 1024 * 1024) invalid("EXCEL_SIZE");
    if (!raw.startsWith("PK")) invalid();
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    let size = 0;
    const files = unzipSync(bytes, {
      filter(entry) {
        if (/vbaProject\.bin$/i.test(entry.name)) invalid();
        if (!/^xl\/(?:_rels\/workbook\.xml\.rels|.+\.xml)$/i.test(entry.name))
          return false;
        size += entry.originalSize;
        if (size > 96 * 1024 * 1024) invalid("EXCEL_SIZE");
        return true;
      },
    });
    const parts = workbookParts(files);
    const strings = sharedStrings(files[parts.strings]);
    const matches = parts.sheets
      .map((path) => checkSheet(files[path], strings, expected))
      .filter((headers) => headers !== undefined);
    if (!matches.length) invalid("EXCEL_HIDDEN");
    if (matches.length > 1) invalid("EXCEL_LAYOUT");
    return { bytes, headers: matches[0] };
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("EXCEL_")) throw e;
    invalid();
  }
}
