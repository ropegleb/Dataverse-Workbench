export type Lang = "en" | "ru";
export type Mode = "formatted" | "both" | "raw";
export type Row = Record<string, unknown>;
export type RecordRef = { name: string; id: string; app?: string };
export type Delegate = {
  id: string;
  objectId: string;
  name: string;
  email: string;
};
export type Acting = {
  origin: string;
  org: string;
  owner: string;
  id: string;
  name: string;
};
export type Env = {
  origin: string;
  org: string;
  user: string;
  tab: number;
  record?: RecordRef;
  acting?: Acting;
};
export type Table = {
  name: string;
  label: string;
  set: string;
  schema: string;
  key: string;
  primary: string;
  objectType?: number;
  external?: boolean;
};
export type Field = {
  name: string;
  label: string;
  type: string;
  editable?: boolean;
  behavior?: string;
  targets?: string[];
  options?: [string, string][];
};
export type Relation = {
  name: string;
  table: string;
  from: string;
  to: string;
  kind: string;
  via?: { table: string; left: string; right: string };
};
export type Meta = { fields: Field[]; relations: Relation[] };
export type View = { name: string; xml: string };
export type Page = {
  rows: Row[];
  cookie?: string;
  more: boolean;
  total?: number;
  limited?: boolean;
};
export type Client = {
  env: Env;
  verify: () => Promise<void>;
  record?: (t: Table, id: string, signal: AbortSignal) => Promise<Row>;
  users?: (term: string, signal: AbortSignal) => Promise<Delegate[]>;
  tables: (lang: Lang) => Promise<Table[]>;
  meta: (name: string, lang: Lang) => Promise<Meta>;
  views: (name: string) => Promise<View[]>;
  clear: () => void;
  read: (table: Table, xml: string, signal: AbortSignal) => Promise<Page>;
  exportExcel?: (
    table: Table,
    xml: string,
    fields: string[],
    signal: AbortSignal,
  ) => Promise<string>;
  lookup: (table: Table, term: string) => Promise<[string, string][]>;
};
export const scope = (e: Env) =>
  [e.origin, e.org, e.user, ...(e.acting ? ["as", e.acting.owner] : [])].join(
    "|",
  );
export const identifier = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
export const guid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
export const lookupType = (type: string) =>
  ["Lookup", "Owner", "Customer"].includes(type);
export const numeric = (type: string) =>
  ["Integer", "BigInt", "Money", "Double", "Decimal"].includes(type);
export const formatted = "@OData.Community.Display.V1.FormattedValue";
export const target = "@Microsoft.Dynamics.CRM.lookuplogicalname";
