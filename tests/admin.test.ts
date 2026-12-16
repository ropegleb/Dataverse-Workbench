import { describe, it, expect } from "vitest";
import {
  apiPath,
  compareEntries,
  normalizeId,
  parseRights,
  type JournalQuery,
} from "../src/admin/api";
import { compareFields } from "../src/admin/compareFields";
import { formatted, target } from "../src/types";
const id = "00000000-1234-4567-89ab-000000000001";
const log: JournalQuery = {
  kind: "traces",
  term: "",
  entity: "",
  message: "",
  since: "",
  status: "",
  limit: 100,
};
const url = (path: string) => new URL(path, "https://example.test/");
describe("Admin read operations", () => {
  it("binds principal access to a validated system user and primary record", () => {
    const path = apiPath({ kind: "access", id, set: "contacts", record: id });
    expect(path).toContain(
      "systemusers(" + id + ")/Microsoft.Dynamics.CRM.RetrievePrincipalAccess",
    );
    expect(JSON.parse(url(path).searchParams.get("@target")!)).toEqual({
      "@odata.id": "contacts(" + id + ")",
    });
    expect(() =>
      apiPath({ kind: "access", id, set: "contacts?bad", record: id }),
    ).toThrow();
    expect(() => apiPath({ kind: "roles", id: "me" })).toThrow();
  });
  it("distinguishes no grants from unreadable responses", () => {
    expect(parseRights("None").has("ReadAccess")).toBe(false);
    expect([...parseRights(3)]).toEqual(["ReadAccess", "WriteAccess"]);
    expect([...parseRights("ReadAccess, AppendToAccess")]).toEqual([
      "ReadAccess",
      "AppendToAccess",
    ]);
    expect(() => parseRights(undefined)).toThrow();
    expect(() => parseRights("unknown")).toThrow();
  });
  it("keeps search values inside escaped OData literals", () => {
    const q = url(
      apiPath({
        ...log,
        term: "A'B&$top=900",
        entity: "contact",
        message: "Create",
        status: "errors",
      }),
    ).searchParams;
    expect(q.getAll("$top")).toEqual(["100"]);
    expect(q.get("$filter")).toContain("contains(typename,'A''B&$top=900')");
    expect(q.get("$filter")).toContain("exceptiondetails ne null");
    expect(q.get("$select")).not.toMatch(/configuration|profile/);
  });
  it("uses a correlation GUID and numeric failure status for async jobs", () => {
    const q = url(
      apiPath({ ...log, kind: "jobs", term: "{" + id + "}", status: "31" }),
    );
    expect(q.pathname).toBe("/asyncoperations");
    expect(q.searchParams.get("$filter")).toBe(
      "correlationid eq " + id + " and statuscode eq 31",
    );
    expect(() => apiPath({ ...log, limit: 10000 })).toThrow();
  });
  it("normalizes record links and GUIDs", () => {
    expect(
      normalizeId("https://example.test/main.aspx?id=%7B" + id + "%7D"),
    ).toBe(id);
    expect(normalizeId("{" + id.toUpperCase() + "}")).toBe(id);
  });
  it("keeps membership differences when the same name has a different ID", () => {
    expect(
      compareEntries(
        new Map([
          ["Sales", "1"],
          ["Team", "a"],
        ]),
        new Map([
          ["Sales", "2"],
          ["Team", "a"],
        ]),
      ).map((x) => x.different),
    ).toEqual([true, false]);
  });
  it("compares raw values and polymorphic lookup targets, ignoring localized display differences", () => {
    const fields = ["ownerid", "flag", "count", "nullable", "same"].map(
      (name) => ({ name, type: "String", label: name }),
    );
    const left = {
      _ownerid_value: id,
      ["_ownerid_value" + target]: "team",
      flag: false,
      count: 0,
      nullable: null,
      same: 1,
      ["same" + formatted]: "True",
    };
    const right = {
      _ownerid_value: id,
      ["_ownerid_value" + target]: "systemuser",
      flag: null,
      count: null,
      nullable: "",
      same: 1,
      ["same" + formatted]: "Да",
    };
    const diff = compareFields(fields, left, right);
    expect(diff.map((x) => x.different)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);
    expect(diff[1].left).toBe("false");
    expect(diff[2].left).toBe("0");
  });
});
