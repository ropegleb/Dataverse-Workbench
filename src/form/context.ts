import { guid, identifier, type Client, type RecordRef } from "../types";

type Collection<T> = { get(): T[] };
type Attribute = {
  getName(): string;
  getRequiredLevel?(): string;
  setRequiredLevel?(value: string): void;
  getUserPrivilege?(): {
    canRead: boolean;
    canUpdate: boolean;
    canCreate: boolean;
  };
};
type ElementApi = {
  getAttribute?(): Attribute | null;
  getName?(): string;
  getLabel?(): string;
  setLabel?(s: string): void;
  getVisible?(): boolean;
  setVisible?(value: boolean): void;
  getDisabled?(): boolean;
  setDisabled?(value: boolean): void;
  sections?: Collection<ElementApi>;
};
type XrmApi = {
  Utility?: {
    getPageContext?(): {
      input?: { pageType?: string; entityName?: string; entityId?: string };
    };
  };
  Page?: {
    data?: {
      entity?: {
        getEntityName(): string;
        getId(): string;
        getIsDirty?(): boolean;
      };
    };
    ui?: {
      controls?: Collection<ElementApi>;
      tabs?: Collection<ElementApi>;
      formSelector?: { getCurrentItem?(): { getId(): string } | null };
    };
  };
};
type Changes = Map<object, () => void>;
type State = { key: string; names: Changes; god: Changes };
export type FormState = RecordRef & {
  ready: boolean;
  names: boolean;
  god: boolean;
  dirty: boolean;
  changed: number;
};
export type Action = "inspect" | "names" | "clear" | "god";

// Chrome serializes this function into the top-level page. Keep it self-contained.
// Only the record reference and switch states cross back to the extension.
export function onForm(
  origin: string,
  action: Action,
  expected: RecordRef | null,
  lang = "en",
): FormState | null {
  if (
    window !== window.top ||
    location.origin !== origin ||
    location.pathname.toLowerCase() !== "/main.aspx"
  )
    return null;
  const host = window as Window & {
    Xrm?: XrmApi;
    __dataverseWorkbenchForm?: State;
  };
  function read<T>(get: () => T, fallback: T): T {
    try {
      return get();
    } catch {
      return fallback;
    }
  }
  function clean(s?: string) {
    const v = (s || "").replace(/^\{|\}$/g, "").toLowerCase();
    return /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(v) ? v : "";
  }
  function clearLabels() {
    for (const restore of host.__dataverseWorkbenchForm?.names.values() || [])
      read(restore, undefined);
  }
  const query = new URLSearchParams(location.search);
  const xrm = host.Xrm;
  const input = read(() => xrm?.Utility?.getPageContext?.()?.input, undefined);
  const page = read(() => xrm?.Page, undefined);
  const entity = read(() => page?.data?.entity, undefined);
  const formName = read(() => entity?.getEntityName(), "");
  const formId = clean(read(() => entity?.getId(), ""));
  const pageType = input?.pageType || (!formName && query.get("pagetype"));
  if (pageType && pageType !== "entityrecord") {
    clearLabels();
    delete host.__dataverseWorkbenchForm;
    return null;
  }
  const name = input?.entityName || formName || query.get("etn") || "";
  const id =
    clean(input?.entityId) ||
    formId ||
    (!formName && !input ? clean(query.get("id") || "") : "");
  if (
    !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name) ||
    (expected && (expected.name !== name || expected.id !== id))
  )
    return null;
  const app = clean(query.get("appid") || "");
  const ui = read(() => page?.ui, undefined);
  const ready = !!ui?.controls && formName === name && id === formId;
  const key = [
    name,
    id,
    read(() => ui?.formSelector?.getCurrentItem?.()?.getId(), ""),
  ].join("/");
  let state = host.__dataverseWorkbenchForm;
  if (state?.key !== key) clearLabels();
  if (state?.key !== key)
    state = host.__dataverseWorkbenchForm = {
      key,
      names: new Map(),
      god: new Map(),
    };
  const dirty = read(() => !!entity?.getIsDirty?.(), true);
  let changed = 0;
  const undo = (items: Changes) => {
    for (const [key, restore] of Array.from(items.entries()).reverse()) {
      read(() => {
        restore();
        items.delete(key);
        changed++;
      }, undefined);
    }
  };
  function badges(controls: ElementApi[], changes: Changes) {
    const fields = new Map<string, string>();
    for (const c of controls) {
      const logical = read(() => c.getAttribute?.()?.getName(), "");
      if (!logical || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(logical)) continue;
      fields.set(logical, logical);
      fields.set(read(() => c.getName?.(), null) || logical, logical);
    }
    if (!fields.size || typeof document === "undefined") return false;
    const installed = new Set<HTMLElement>();
    const marker = "data-dvw-logical";
    function add(label: HTMLElement, logical: string) {
      if (label.querySelector("[" + marker + "]")) return;
      const button = document.createElement("button");
      button.setAttribute(marker, logical);
      button.type = "button";
      button.title = (lang === "ru" ? "Скопировать " : "Copy ") + logical;
      button.textContent = logical;
      button.style.cssText =
        "display:block;flex:none;box-sizing:border-box;width:max-content;max-width:100%;margin:3px 0 1px;padding:1px 6px;background:#f6f2ff;color:#562a94;border:1px solid #ab83da;border-radius:4px;cursor:pointer;font:600 12px/17px Segoe UI,Arial,sans-serif;white-space:normal;overflow-wrap:anywhere;text-align:left;text-transform:none;letter-spacing:normal";
      button.onmousedown = (e) => {
        e.preventDefault();
        e.stopPropagation();
      };
      let timer = 0;
      button.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(logical);
          button.textContent = lang === "ru" ? "✓ Скопировано" : "✓ Copied!";
          button.style.background = "#006962";
        } catch {
          button.textContent =
            lang === "ru" ? "Ошибка копирования" : "Copy failed";
          button.style.background = "#a12961";
        }
        button.style.color = "white";
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          button.textContent = logical;
          button.style.background = "#f6f2ff";
          button.style.color = "#562a94";
        }, 1300);
      };
      label.append(button);
      installed.add(button);
    }
    function paint() {
      for (const item of installed)
        if (!item.isConnected) installed.delete(item);
      // UCI renders labels on demand when tabs expand. Match controls before
      // attribute names so multiple instances get an independent copy action.
      for (const node of document.querySelectorAll<HTMLElement>(
        '[data-id$="-field-label" i],[data-id$="-FieldSectionItemContainer" i],label[for]',
      )) {
        const key = node.dataset.id || node.getAttribute("for") || "";
        const base = key
          .replace(/-(field-label|FieldSectionItemContainer)$/i, "")
          .split(".fieldControl")[0];
        const logical =
          fields.get(base) ||
          fields.get(
            base.replace(/^header_(process_)?/, "").replace(/_\d+$/, ""),
          );
        if (!logical) continue;
        const label = /SectionItemContainer$/i.test(key)
          ? node.querySelector<HTMLElement>('[data-id$="-field-label" i],label')
          : node;
        if (
          !label ||
          label.closest("[" + marker + "]") ||
          label
            .closest('[data-id$="-field-label" i]')
            ?.querySelector("[" + marker + "]")
        )
          continue;
        add(label, logical);
      }
    }
    paint();
    if (
      !installed.size &&
      !document.querySelector(
        '[data-id$="-FieldSectionItemContainer" i],[data-id$="-field-label" i]',
      )
    )
      return false;
    let timer = 0;
    const observer = new MutationObserver(() => {
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = 0;
        const input = read(
          () => xrm?.Utility?.getPageContext?.()?.input,
          undefined,
        );
        const current = read(() => xrm?.Page?.data?.entity, undefined);
        if (
          (input?.pageType && input.pageType !== "entityrecord") ||
          read(() => current?.getEntityName(), name) !== name ||
          clean(read(() => current?.getId(), id)) !== id
        ) {
          undo(changes);
          return;
        }
        paint();
      }, 120);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    changes.set(observer, () => {
      observer.disconnect();
      window.clearTimeout(timer);
      for (const item of installed) item.remove();
      installed.clear();
    });
    changed = installed.size || 1;
    return true;
  }
  if (action !== "inspect") {
    if (!ready) return null;
    if (action === "clear") undo(state.names);
    else if (action === "god" && state.god.size) undo(state.god);
    else {
      const tabs = read(() => ui?.tabs?.get() || [], []);
      const nodes = [
        ...tabs,
        ...tabs.flatMap((tab) => read(() => tab.sections?.get() || [], [])),
        ...read(() => ui?.controls?.get() || [], []),
      ];
      const decorated =
        action === "names" &&
        (state.names.size > 0 || badges(nodes, state.names));
      for (const control of decorated ? [] : nodes) {
        const attr = read(() => control.getAttribute?.(), null);
        if (action === "names") {
          read(() => {
            const logical =
              attr?.getName() || (!control.getAttribute && control.getName?.());
            const label = control.getLabel?.();
            if (
              !logical ||
              typeof label !== "string" ||
              !control.setLabel ||
              state.names.has(control)
            )
              return;
            const next =
              "[" +
              logical +
              "]" +
              (label && label !== logical ? " " + label : "");
            if (next === label) return;
            control.setLabel(next);
            state.names.set(control, () => {
              if (control.getLabel?.() === next) control.setLabel?.(label);
            });
            changed++;
          }, undefined);
          continue;
        }
        const rights = read(() => attr?.getUserPrivilege?.(), null);
        if (rights === null || rights?.canRead === false) continue;
        if (
          control.setVisible &&
          read(() => control.getVisible?.(), true) === false
        ) {
          read(() => {
            control.setVisible!(true);
            state.god.set(control, () => control.setVisible!(false));
            changed++;
          }, undefined);
        }
        if (!attr || (id ? rights?.canUpdate : rights?.canCreate) === false)
          continue;
        if (
          control.setDisabled &&
          read(() => control.getDisabled?.(), false) === true
        ) {
          read(() => {
            const previous = state.god.get(control);
            control.setDisabled!(false);
            state.god.set(control, () => {
              try {
                control.setDisabled!(true);
              } finally {
                previous?.();
              }
            });
            changed++;
          }, undefined);
        }
        const level = read(() => attr.getRequiredLevel?.(), undefined);
        if (
          attr.setRequiredLevel &&
          level === "required" &&
          !state.god.has(attr)
        ) {
          read(() => {
            attr.setRequiredLevel!("none");
            state.god.set(attr, () => attr.setRequiredLevel!(level));
            changed++;
          }, undefined);
        }
      }
    }
  }
  return {
    name,
    id,
    app,
    ready,
    dirty,
    names: !!state.names.size,
    god: !!state.god.size,
    changed,
  };
}

export async function formAction(
  client: Client,
  action: Action = "inspect",
  expected?: RecordRef,
  lang = "en",
) {
  if (import.meta.env.DEV) return null;
  if (action !== "inspect") await client.verify();
  const [out] = await chrome.scripting.executeScript({
    target: { tabId: client.env.tab, frameIds: [0] },
    world: "MAIN",
    func: onForm,
    args: [
      client.env.origin,
      action,
      expected ? { name: expected.name, id: expected.id } : null,
      lang,
    ],
  });
  const result = out?.result;
  if (
    !result ||
    typeof result.name !== "string" ||
    typeof result.id !== "string" ||
    !identifier.test(result.name) ||
    (result.id && !guid.test(result.id))
  )
    return null;
  return result;
}
export function recordUrl(origin: string, ref: RecordRef) {
  if (!identifier.test(ref.name) || !guid.test(ref.id))
    throw Error("Invalid record");
  const url = new URL("/main.aspx", origin);
  if (ref.app && guid.test(ref.app)) url.searchParams.set("appid", ref.app);
  url.searchParams.set("pagetype", "entityrecord");
  url.searchParams.set("etn", ref.name);
  url.searchParams.set("id", ref.id);
  return url.href;
}
