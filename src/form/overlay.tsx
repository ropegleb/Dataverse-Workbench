import Admin from "../admin/Admin";
import { isAdmin, needsRecord } from "../admin/tools";
import adminStyles from "../admin/style.css?inline";
import { createRoot } from "react-dom/client";
import { connect, supported } from "../bridge";
import type { OverlayHost } from "./mount";
import Inspector from "./Inspector";
import styles from "./inspector.css?inline";

const host = globalThis as OverlayHost;
host.dvWorkbenchInspector = ({ env, lang, tool, dark }) => {
  if (
    !supported(location.href) ||
    location.origin !== env.origin ||
    window.top !== window ||
    ((!isAdmin(tool) || needsRecord(tool)) && !env.record?.name)
  )
    return false;
  host.dvWorkbenchDismiss?.();
  const source = location.href;
  const element = document.createElement("div");
  element.id = "dv-workbench-inspector";
  const shadow = element.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles + adminStyles);
  shadow.adoptedStyleSheets = [sheet];
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", "Dataverse Workbench");
  dialog.lang = lang;
  dialog.dir = "ltr";
  dialog.dataset.theme = dark ? "dark" : "light";
  shadow.append(dialog);
  document.body.append(element);
  const root = createRoot(dialog);
  const client = connect(env);
  function close() {
    if (host.dvWorkbenchDismiss !== close) return;
    delete host.dvWorkbenchDismiss;
    window.clearInterval(watch);
    window.removeEventListener("pagehide", close);
    root.unmount();
    dialog.close();
    element.remove();
  }
  const watch = window.setInterval(() => {
    if (location.href !== source || !element.isConnected || !chrome.runtime.id)
      close();
  }, 500);
  host.dvWorkbenchDismiss = close;
  window.addEventListener("pagehide", close);
  dialog.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  dialog.onclick = (e) => {
    if (e.target === dialog) close();
  };
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };
  dialog.showModal();
  root.render(
    isAdmin(tool) ? (
      <Admin client={client} initial={tool} lang={lang} close={close} />
    ) : (
      <Inspector client={client} lang={lang} toolId={tool} close={close} />
    ),
  );
  return true;
};
