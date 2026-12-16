import { afterEach, describe, it, expect, vi } from "vitest";
import { onForm, recordUrl } from "../src/form/context";
import { explainDelegation } from "../src/form/delegationError";
import { currentUserPath } from "../src/bridge";
import { delegationRule, verificationRule } from "../src/form/delegation";
import { scope, formatted, target } from "../src/types";
import { properties, selected } from "../src/form/inspection";
const origin = "https://forms.crm.dynamics.com";
const id = "12345678-1234-1234-1234-123456789abc";
const ref = { name: "contact", id };
function fixture() {
  const controls: unknown[] = [];
  const tabs: unknown[] = [];
  const input = {
    pageType: "entityrecord",
    entityName: "contact",
    entityId: "{" + id.toUpperCase() + "}",
  };
  const xrm = {
    Utility: { getPageContext: () => ({ input }) },
    Page: {
      data: {
        entity: {
          getEntityName: () => "contact",
          getId: () => input.entityId,
          getIsDirty: () => false,
        },
      },
      ui: { controls: { get: () => controls }, tabs: { get: () => tabs } },
    },
  };
  const host = { Xrm: xrm };
  vi.stubGlobal("window", Object.assign(host, { top: host }));
  vi.stubGlobal("location", new URL("/main.aspx", origin));
  return { controls, tabs, input };
}
afterEach(() => vi.unstubAllGlobals());
describe("Form tools", () => {
  it("uses the active form instead of stale query string values", () => {
    const { input } = fixture();
    vi.stubGlobal(
      "location",
      new URL("/main.aspx?etn=account&id=" + id, origin),
    );
    expect(onForm(origin, "inspect", null)).toMatchObject({
      ...ref,
      ready: true,
    });
    input.entityId = "";
    expect(onForm(origin, "inspect", null)?.id).toBe("");
    expect(onForm(origin, "god", ref)).toBeNull();
    input.pageType = "entitylist";
    expect(onForm(origin, "inspect", null)).toBeNull();
  });
  it("does not touch other origins or frames", () => {
    fixture();
    expect(
      onForm("https://other.crm.dynamics.com", "inspect", null),
    ).toBeNull();
    vi.stubGlobal("window", { top: {} });
    expect(onForm(origin, "inspect", null)).toBeNull();
  });
  it("restores duplicate controls independently and preserves an app label change", () => {
    const { controls } = fixture();
    const labels = ["Email", "Business email"];
    controls.push(
      {
        getAttribute() {
          throw Error();
        },
      },
      ...labels.map((_, i) => ({
        getAttribute: () => ({ getName: () => "emailaddress1" }),
        getLabel: () => labels[i],
        setLabel: (v: string) => (labels[i] = v),
      })),
    );
    expect(onForm(origin, "names", ref)?.changed).toBe(2);
    expect(onForm(origin, "names", ref)?.changed).toBe(0);
    labels[1] = "Changed by business rule";
    onForm(origin, "clear", ref);
    expect(labels).toEqual(["Email", "Changed by business rule"]);
  });
  it("respects denied field privileges, restores sections and leaves form data alone", () => {
    const { controls, tabs } = fixture();
    const visible = [false, false, false];
    const control = (i: number) => ({
      getVisible: () => visible[i],
      setVisible: (v: boolean) => (visible[i] = v),
    });
    tabs.push({ ...control(0), sections: { get: () => [control(1)] } });
    const unlock = vi.fn(),
      required = vi.fn();
    controls.push({
      ...control(2),
      getAttribute: () => ({
        getUserPrivilege: () => ({ canRead: false, canUpdate: false }),
        getRequiredLevel: () => "required",
        setRequiredLevel: required,
      }),
      getDisabled: () => true,
      setDisabled: unlock,
    });
    expect(onForm(origin, "god", ref)?.god).toBe(true);
    expect(visible).toEqual([true, true, false]);
    expect(unlock).not.toHaveBeenCalled();
    expect(required).not.toHaveBeenCalled();
    expect(onForm(origin, "god", ref)?.god).toBe(false);
    expect(visible).toEqual([false, false, false]);
  });
  it("only builds links from validated app and record references", () => {
    expect(recordUrl(origin, { ...ref, app: "x&bad=true" })).toBe(
      origin + "/main.aspx?pagetype=entityrecord&etn=contact&id=" + id,
    );
    expect(() => recordUrl(origin, { ...ref, id: "" })).toThrow();
    expect(() => recordUrl(origin, { ...ref, name: "a&b" })).toThrow();
  });
});
describe("Delegation", () => {
  it("restricts the header to one tab and Web API with a GET-only verification rule", () => {
    vi.stubGlobal("chrome", {
      declarativeNetRequest: {
        ResourceType: {
          XMLHTTPREQUEST: "xmlhttprequest",
          MAIN_FRAME: "main_frame",
          SUB_FRAME: "sub_frame",
        },
        RequestMethod: { GET: "get" },
        RuleActionType: { MODIFY_HEADERS: "modifyHeaders" },
        HeaderOperation: { SET: "set" },
      },
    });
    const rule = delegationRule(42, origin, id);
    expect(rule.condition).toEqual({
      tabIds: [42],
      urlFilter: "|" + origin + "/api/data/v",
      resourceTypes: ["xmlhttprequest", "main_frame", "sub_frame"],
    });
    const verify = verificationRule(42, origin, id, "CallerObjectId");
    expect(verify.condition.requestMethods).toEqual(["get"]);
    expect(verify.condition.tabIds).toEqual([42]);
    const api = "|" + origin + "/api/data/v9.2/";
    expect(verify.condition.urlFilter).toBe(api + "WhoAmI|");
    const filtered = verificationRule(
      42,
      origin,
      id,
      "CallerObjectId",
      "filter",
    );
    expect(filtered.condition.urlFilter).toBe(api + currentUserPath + "|");
    expect(filtered.condition.requestMethods).toEqual(["get"]);
    expect(rule.action.requestHeaders).toEqual([
      { header: "CallerObjectId", operation: "set", value: id },
    ]);
  });
  it("keeps delegated saved queries separate by caller and effective identity", () => {
    const env = { user: id, org: "org", origin, tab: 42 };
    const actor = { id, org: "org", origin, owner: "owner", name: "Test" };
    expect(
      new Set([
        scope(env),
        scope({ ...env, acting: actor }),
        scope({ ...env, acting: { ...actor, owner: "other" } }),
      ]).size,
    ).toBe(3);
  });
});

describe("Record inspector", () => {
  it("keeps lookup annotations next to the API key without duplicating the logical field", () => {
    const key = "_ownerid_value";
    const rows = properties(
      [{ name: "ownerid", label: "Owner", type: "Owner" }],
      {
        [key]: id,
        [key + target]: "systemuser",
        [key + formatted]: "Alex",
        [key + "@Microsoft.Dynamics.CRM.associatednavigationproperty"]:
          "ownerid",
        "@odata.etag": "ignored",
      },
    );
    expect(rows.map((p) => p.key)).toEqual([
      key,
      key + "_Formatted",
      key + "_LogicalName",
      key + "_NavigationProperty",
    ]);
    expect(rows[0].lookup).toEqual({ name: "systemuser", id });
    expect(rows[0].field?.name).toBe("ownerid");
  });
  it("preserves null, false and zero while rejecting an invalid lookup target", () => {
    const rows = properties([], {
      a: null,
      b: false,
      c: 0,
      d: id,
      ["d" + target]: "account&bad=true",
    });
    expect(rows.map((p) => p.value)).toEqual([
      null,
      "false",
      "0",
      id,
      "account&bad=true",
    ]);
    expect(rows[3].lookup).toBeUndefined();
  });
  it("identifies every selected code, including Boolean false", () => {
    expect([...selected("0, 7, 19")]).toEqual(["0", "7", "19"]);
    expect([...selected(false)]).toEqual(["0"]);
    expect([...selected(null)]).toEqual([]);
  });
});

describe("Delegation diagnostics", () => {
  const en = (text: string) => text;
  it("separates tab failures from denied access", () => {
    expect(explainDelegation("RULE", en).text).toContain("Chrome");
    expect(explainDelegation("RULE_IDENTITY", en).text).toContain("removed");
    expect(explainDelegation("HTTP|403||", en).text).toContain(
      "denied delegation",
    );
    expect(explainDelegation("403", en).text).toContain("current session");
    expect(explainDelegation("401", en).text).toContain("sign-in");
  });
  it("shows only allowlisted error details", () => {
    const privateText = "user@example.test";
    expect(
      explainDelegation("HTTP|400|" + privateText + "|" + privateText, en)
        .diagnostic,
    ).toBe("HTTP 400");
    expect(explainDelegation(privateText, en).text).not.toContain(privateText);
    expect(
      explainDelegation("PRIVILEGE|403|0x80040220|" + id, en).diagnostic,
    ).toContain(id);
  });
});
