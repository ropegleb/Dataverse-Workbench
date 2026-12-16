import { currentUserPath, type CallerHeader } from "../bridge";
import type { Acting, Delegate } from "../types";
export type DelegationRequest =
  | {
      op: "start";
      tab: number;
      user: Delegate;
      org: string;
      owner: string;
      origin: string;
    }
  | { op: "stop"; tab: number };
export const sessionKey = (tab: number) => "acting:" + tab;
export async function actingFor(tab: number): Promise<Acting | undefined> {
  const key = sessionKey(tab);
  return (await chrome.storage.session.get(key))[key] as Acting | undefined;
}
export async function changeDelegation(request: DelegationRequest) {
  const result = await chrome.runtime.sendMessage(request).catch(() => null);
  if (!result?.ok) throw Error(result?.error || "WORKER");
}
export function delegationRule(
  tab: number,
  origin: string,
  value: string,
  header: CallerHeader = "CallerObjectId",
): chrome.declarativeNetRequest.Rule {
  return {
    id: tab,
    priority: 1,
    condition: {
      tabIds: [tab],
      urlFilter: "|" + origin + "/api/data/v",
      resourceTypes: [
        chrome.declarativeNetRequest.ResourceType.XMLHTTPREQUEST,
        chrome.declarativeNetRequest.ResourceType.MAIN_FRAME,
        chrome.declarativeNetRequest.ResourceType.SUB_FRAME,
      ],
    },
    action: {
      type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
      requestHeaders: [
        {
          header,
          operation: chrome.declarativeNetRequest.HeaderOperation.SET,
          value,
        },
      ],
    },
  };
}

// Only the two read-only identity endpoints can receive the header until
// the selected user's ID has been verified. No application writes match.
export function verificationRule(
  tab: number,
  origin: string,
  value: string,
  header: CallerHeader,
  check: "who" | "filter" = "who",
) {
  const api = chrome.declarativeNetRequest;
  const rule = delegationRule(tab, origin, value, header);
  rule.condition = {
    tabIds: [tab],
    resourceTypes: [api.ResourceType.XMLHTTPREQUEST],
    requestMethods: [api.RequestMethod.GET],
    urlFilter:
      "|" +
      origin +
      "/api/data/v9.2/" +
      (check === "who" ? "WhoAmI" : currentUserPath) +
      "|",
    isUrlFilterCaseSensitive: true,
  };
  return rule;
}
