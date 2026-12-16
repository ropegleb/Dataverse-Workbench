import { describe, expect, it } from "vitest";
import { account, id } from "../src/fixtures";
import { fresh } from "../src/find/query";
import { recordTarget } from "../src/find/record";

const origin = "https://sample.crm.dynamics.com";
const row = { accountid: id(1), ownerid: id(2) };

describe("Record actions", () => {
  it("uses the returned primary ID and the source organization", () => {
    const result = recordTarget(origin, account, fresh(account), row);
    expect(result).toEqual({
      id: id(1),
      href: origin + "/main.aspx?pagetype=entityrecord&etn=account&id=" + id(1),
    });
  });
  it("does not use a lookup or a linked record as the parent ID", () => {
    const q = fresh(account);
    q.columns.push({ name: "ownerid", alias: "accountid" });
    expect(recordTarget(origin, account, q, row)).toBeUndefined();
    q.columns = [{ source: "child", name: "accountid", alias: "accountid" }];
    expect(recordTarget(origin, account, q, row)).toBeUndefined();
  });
  it("only links distinct results with an explicitly selected key", () => {
    const q = fresh(account);
    q.distinct = true;
    expect(recordTarget(origin, account, q, row)).toBeUndefined();
    q.columns.push({ name: "accountid", alias: "projected" });
    expect(recordTarget(origin, account, q, row)).toBeUndefined();
    expect(recordTarget(origin, account, q, { projected: id(3) })?.id).toBe(
      id(3),
    );
  });
  it("omits actions on grouped, XML-only, and mismatched results", () => {
    const q = fresh(account);
    expect(recordTarget(origin, account, undefined, row)).toBeUndefined();
    expect(
      recordTarget(origin, account, { ...q, aggregate: true }, row),
    ).toBeUndefined();
    expect(
      recordTarget(origin, account, { ...q, name: "contact" }, row),
    ).toBeUndefined();
  });
  it.each([null, "", "invalid", id(1) + "&extra", 123])(
    "rejects an invalid primary key %s",
    (accountid) => {
      expect(
        recordTarget(origin, account, fresh(account), { accountid }),
      ).toBeUndefined();
    },
  );
});
