import { probe, supported } from "./bridge";
import {
  actingFor,
  delegationRule,
  verificationRule,
  sessionKey,
  type DelegationRequest,
} from "./form/delegation";
import { guid, identifier, type Acting, type RecordRef } from "./types";

// Rules are session-only. The tab ID is also the rule ID, so closing one
// session never touches the identity of a different tab on the same host.
const network = chrome.declarativeNetRequest;
const pending = new Set<number>();

async function mark(tabId: number, actor?: Acting) {
  await chrome.action.setBadgeText({ tabId, text: actor ? "AS" : "" });
  await chrome.action.setTitle({
    tabId,
    title: actor
      ? "Dataverse Workbench · " + actor.name
      : "Dataverse Workbench",
  });
  if (actor)
    await chrome.action.setBadgeBackgroundColor({ tabId, color: "#A82560" });
  await chrome.scripting
    .executeScript({
      target: { tabId, frameIds: [0] },
      world: "ISOLATED",
      args: [actor?.name || ""],
      func: (name: string) => {
        document.getElementById("dv-workbench-delegation")?.remove();
        if (!name) return;
        const note = document.createElement("div");
        note.id = "dv-workbench-delegation";
        note.textContent = "Dataverse Workbench  ·  " + name;
        note.style.cssText =
          "position:fixed;z-index:2147483647;bottom:6px;left:50%;transform:translateX(-50%);max-width:75vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;pointer-events:none;background:#902052;color:white;font:600 12px/24px Segoe UI,sans-serif;padding:0 12px;border-radius:12px;box-shadow:0 1px 6px #0003";
        document.body?.append(note);
      },
    })
    .catch(() => {});
}
async function remove(tab: number) {
  await network.updateSessionRules({ removeRuleIds: [tab] });
  await chrome.storage.session.remove(sessionKey(tab));
  await mark(tab).catch(() => {});
}
async function verifyRule(
  source: chrome.tabs.Tab,
  actor: Acting,
  objectId: string,
) {
  const tab = source.id!;
  headers: for (const header of ["CallerObjectId", "MSCRMCallerID"] as const) {
    const value = header === "CallerObjectId" ? objectId : actor.id;
    for (const check of ["who", "filter"] as const) {
      try {
        await network.updateSessionRules({
          removeRuleIds: [tab],
          addRules: [verificationRule(tab, actor.origin, value, header, check)],
        });
      } catch (cause) {
        throw Error("RULE", { cause });
      }
      try {
        const current = await probe(source, actor, check === "who");
        if (current.org !== actor.org || current.origin !== actor.origin)
          throw Error("DISCONNECTED");
        if (current.user.toLowerCase() === actor.id.toLowerCase())
          return { value, header };
        if (current.user.toLowerCase() !== actor.owner.toLowerCase())
          throw Error("WRONG_USER");
      } catch (e) {
        if (
          header === "CallerObjectId" &&
          (e as Error).message.startsWith("HEADER|400|")
        )
          continue headers;
        throw e;
      }
    }
  }
  throw Error("UNCHANGED");
}

async function change(req: DelegationRequest) {
  const tab = req.tab;
  if (!Number.isInteger(tab) || tab <= 0 || pending.has(tab))
    throw Error("BUSY");
  pending.add(tab);
  try {
    const current = await actingFor(tab);
    if (req.op === "stop") {
      await remove(tab);
      return;
    }
    if (current) throw Error("BUSY");
    const source = await chrome.tabs.get(tab);
    if (!source.active) throw Error("DISCONNECTED");
    const env = await probe(source);
    if (
      env.org !== req.org ||
      env.user !== req.owner ||
      env.origin !== req.origin
    )
      throw Error("DISCONNECTED");
    if (
      !guid.test(req.user.id) ||
      !guid.test(req.user.objectId) ||
      req.user.id.toLowerCase() === env.user.toLowerCase()
    )
      throw Error("INVALID_USER");
    const actor: Acting = {
      name: req.user.name.slice(0, 150),
      origin: env.origin,
      org: env.org,
      id: req.user.id,
      owner: env.user,
    };
    let step = "VERIFY";
    try {
      const { value, header } = await verifyRule(
        source,
        actor,
        req.user.objectId,
      );
      const fresh = await chrome.tabs.get(tab);
      if (!fresh.active || fresh.url !== source.url)
        throw Error("DISCONNECTED");
      // Make Stop available before the session rule can affect the host app.
      step = "SESSION";
      await chrome.storage.session.set({ [sessionKey(tab)]: actor });
      await mark(tab, actor);
      step = "RULE";
      await network.updateSessionRules({
        removeRuleIds: [tab],
        addRules: [delegationRule(tab, env.origin, value, header)],
      });
      step = "ACTIVE";
      const effective = await probe(await chrome.tabs.get(tab), actor);
      if (
        effective.origin !== env.origin ||
        effective.org !== env.org ||
        effective.user.toLowerCase() !== actor.id.toLowerCase()
      )
        throw Error("RULE_IDENTITY");
      const live = await chrome.tabs.get(tab);
      if (
        !live.url ||
        !supported(live.url) ||
        new URL(live.url).origin !== env.origin
      )
        throw Error("DISCONNECTED");
    } catch (e) {
      try {
        await remove(tab);
      } catch {
        throw Error("CLEANUP");
      }
      if (step === "VERIFY") throw e;
      if (
        step === "ACTIVE" &&
        ["DISCONNECTED", "RULE_IDENTITY"].includes((e as Error).message)
      )
        throw e;
      const status = (e as Error).message;
      throw Error(step + (/^\d{3}$/.test(status) ? "|" + status : ""), {
        cause: e,
      });
    }
  } finally {
    pending.delete(tab);
  }
}
// Only an inspector in our own top-frame isolated world can detach a record.
chrome.runtime.onMessage.addListener((req, sender, respond) => {
  if (
    req?.op !== "detach" ||
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    !sender.tab?.id ||
    !sender.url ||
    !supported(sender.url)
  )
    return;
  const tab = sender.tab;
  async function detach() {
    if (req.tool !== "fields" && req.tool !== "options") throw Error();
    const { name, id, app } = req.record as RecordRef;
    if (
      !identifier.test(name) ||
      !(guid.test(id) || (id === "" && req.tool === "options"))
    )
      throw Error();
    const acting = await actingFor(tab.id!);
    const env = await probe(tab, acting);
    if (
      env.user !== req.user ||
      env.org !== req.org ||
      env.origin !== new URL(sender.url!).origin
    )
      throw Error();
    if (acting && acting.id.toLowerCase() !== env.user.toLowerCase())
      throw Error();
    const key = crypto.randomUUID();
    await chrome.storage.session.set({
      [key]: {
        ...env,
        acting,
        record: { name, id, app: app && guid.test(app) ? app : undefined },
      },
    });
    await chrome.tabs.create({
      url: chrome.runtime.getURL("index.html?" + req.tool + "#" + key),
    });
  }
  detach().then(
    () => respond(true),
    () => respond(false),
  );
  return true;
});
chrome.runtime.onMessage.addListener(
  (req: DelegationRequest, sender, respond) => {
    if (
      sender.id !== chrome.runtime.id ||
      sender.url !== chrome.runtime.getURL("popup.html") ||
      !["start", "stop"].includes(req?.op)
    )
      return;
    change(req).then(
      () => respond({ ok: true }),
      (error) => respond({ ok: false, error: error.message }),
    );
    return true;
  },
);
chrome.tabs.onRemoved.addListener(async (tab) => {
  if (await actingFor(tab)) await remove(tab).catch(() => {});
});
chrome.tabs.onUpdated.addListener(async (tab, change, info) => {
  if (!change.status && !change.url) return;
  const actor = await actingFor(tab);
  if (!actor || pending.has(tab)) return;
  if (
    !info.url ||
    !supported(info.url) ||
    new URL(info.url).origin !== actor.origin
  ) {
    await remove(tab);
    return;
  }
  if (change.status === "complete") {
    const verified = await probe(info, actor).catch(() => null);
    if (pending.has(tab) || !(await actingFor(tab))) return;
    if (!verified) {
      await mark(tab, actor).catch(() => {});
      return;
    }
    if (
      verified.org !== actor.org ||
      verified.user.toLowerCase() !== actor.id.toLowerCase()
    )
      await remove(tab);
    else await mark(tab, actor);
  }
});
