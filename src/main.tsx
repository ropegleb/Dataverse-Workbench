import { isAdmin } from "./admin/tools";
import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  FluentProvider,
  webLightTheme,
  webDarkTheme,
  Button,
} from "@fluentui/react-components";
import { Settings20Regular, Building20Regular } from "@fluentui/react-icons";
import { available, tools } from "./registry";
import { Language, Dialog, DecisionProvider } from "./ui";
import { connect, probe } from "./bridge";
import { Launcher, DelegationBar } from "./form/Launcher";
import { actingFor, sessionKey } from "./form/delegation";
import type { Acting, Client, Lang, Env, RecordRef } from "./types";
import { mountInspector } from "./form/mount";
import { formAction } from "./form/context";
import "./style.css";
import "./form/style.css";
import "./form/inspector.css";
const popup = location.pathname.endsWith("popup.html");
const entries = Object.fromEntries(
  tools.map((tool) => [tool.id, lazy(tool.load)]),
);
const scheme = matchMedia("(prefers-color-scheme:dark)");
async function clientForPage(onActor: (tab: number, actor?: Acting) => void) {
  if (import.meta.env.DEV) return (await import("./fixtures")).demo();
  if (popup) {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    if (!tab?.id) throw Error("DISCONNECTED");
    const acting = await actingFor(tab.id);
    onActor(tab.id, acting);
    const env = await probe(tab, acting);
    if (
      acting &&
      (acting.org !== env.org ||
        acting.origin !== env.origin ||
        acting.id.toLowerCase() !== env.user.toLowerCase())
    )
      throw Error("DISCONNECTED");
    return connect({ ...env, acting });
  }
  const key = location.hash.slice(1);
  if (!/^[a-f0-9-]{36}$/.test(key)) throw Error("DISCONNECTED");
  const env = (await chrome.storage.session.get(key))[key] as Env;
  if (!env) throw Error("DISCONNECTED");
  const actor = await actingFor(env.tab);
  if (actor?.owner !== env.acting?.owner || actor?.id !== env.acting?.id)
    throw Error("DISCONNECTED");
  const client = connect(env);
  await client.verify();
  return client;
}
function App() {
  const [lang, L] = useState<Lang>(
    (localStorage.lang as Lang) ||
      (navigator.language.startsWith("ru") ? "ru" : "en"),
  );
  const [theme, T] = useState(localStorage.theme || "system"),
    [system, S] = useState(scheme.matches);
  const [prefs, P] = useState(false),
    [client, C] = useState<Client>(),
    [error, E] = useState(""),
    [tool, A] = useState(location.search.slice(1) || tools[0].id);
  const t = (a: string, b: string) => (lang === "ru" ? b : a);
  const dark = theme === "dark" || (theme === "system" && system);
  const [session, setSession] = useState<{ tab: number; actor?: Acting }>();
  const load = () => {
    C(undefined);
    E("");
    clientForPage((tab, actor) => setSession({ tab, actor }))
      .then(C)
      .catch((e) => E(e.message));
  };
  useEffect(() => {
    load();
    scheme.onchange = (e) => S(e.matches);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.theme = theme;
    localStorage.lang = lang;
  }, [lang, dark, theme]);
  useEffect(() => {
    if (popup || !client || import.meta.env.DEV) return;
    const key = sessionKey(client.env.tab);
    function changed(changes: Record<string, chrome.storage.StorageChange>) {
      if (changes[key]) {
        C(undefined);
        E("DISCONNECTED");
      }
    }
    chrome.storage.session.onChanged.addListener(changed);
    return () => chrome.storage.session.onChanged.removeListener(changed);
  }, [client]);
  const items = client ? available(client) : [];
  const id = items.find((i) => i.id === tool)?.id || items[0]?.id;
  const Entry = entries[id];
  const launch = async (id: string, record?: RecordRef) => {
    if (!client) return;
    if (import.meta.env.DEV) {
      location.href = "/index.html?" + id;
      return;
    }
    if (isAdmin(id) || id === "fields" || id === "options") {
      if (record && !(await formAction(client, "inspect", record)))
        throw Error("DISCONNECTED");
      await mountInspector({
        tool: id,
        env: { ...client.env, record },
        lang,
        dark,
      });
      window.close();
      return;
    }
    const key = crypto.randomUUID();
    await chrome.storage.session.set({ [key]: { ...client.env, record } });
    await chrome.tabs.create({
      url: chrome.runtime.getURL("index.html?" + id + "#" + key),
    });
    window.close();
  };
  const brand = (
    <div className="brand row">
      <img width="30" height="30" src="/icons/icon64.png" />
      Dataverse Workbench
    </div>
  );
  const env = client && (
    <div className="env row" title={client.env.origin}>
      <span className="dot" />
      {new URL(client.env.origin).hostname}
    </div>
  );
  return (
    <Language.Provider value={lang}>
      <FluentProvider theme={dark ? webDarkTheme : webLightTheme}>
        <main className={popup ? "popup" : ""}>
          <header>
            {brand}
            {!popup &&
              items
                .filter((i) =>
                  tool === "find" ? i.id === "find" : i.id !== "find",
                )
                .map((i) => (
                  <button
                    key={i.id}
                    className={i.id === "find" ? "tool" : "tool inspector-tool"}
                    aria-pressed={i.id === id}
                    onClick={() => A(i.id)}
                  >
                    <i.icon />
                    {i.name[lang]}
                  </button>
                ))}
            <span className="spacer" />
            {!popup && env}
            <button
              aria-label={t("Settings", "Настройки")}
              onClick={() => P(true)}
            >
              <Settings20Regular />
            </button>
          </header>
          {session?.actor ? (
            <DelegationBar
              actor={session.actor}
              tab={session.tab}
              refresh={load}
              client={client}
            />
          ) : client?.env.acting ? (
            <DelegationBar actor={client.env.acting} tab={client.env.tab} />
          ) : null}
          {!client ? (
            <div className="welcome">
              <Building20Regular />
              <h2>
                {error
                  ? t("Connect to Dataverse", "Подключение к Dataverse")
                  : t("Connecting…", "Подключение…")}
              </h2>
              {error && (
                <>
                  <p>
                    {t(
                      "Open a signed-in Dynamics 365 or Power Apps model-driven app (main.aspx), then click the extension on that tab.",
                      "Откройте вкладку Dynamics 365 или Power Apps (main.aspx), войдите в систему и нажмите значок расширения.",
                    )}
                  </p>
                  <Button onClick={load}>{t("Retry", "Повторить")}</Button>
                </>
              )}
            </div>
          ) : popup ? (
            <Launcher
              client={client}
              lang={lang}
              launch={launch}
              refresh={load}
            />
          ) : (
            <Suspense fallback={<progress />}>
              <DecisionProvider>
                <Entry client={client} lang={lang} toolId={id} />
              </DecisionProvider>
            </Suspense>
          )}
          {prefs && (
            <Dialog title={t("Settings", "Настройки")} close={() => P(false)}>
              <label>
                {t("Language", "Язык")}
                <select
                  value={lang}
                  onChange={(e) => L(e.target.value as Lang)}
                >
                  <option value="en">English</option>
                  <option value="ru">Русский</option>
                </select>
              </label>
              <label>
                {t("Theme", "Тема")}
                <select value={theme} onChange={(e) => T(e.target.value)}>
                  <option value="system">{t("System", "Системная")}</option>
                  <option value="light">{t("Light", "Светлая")}</option>
                  <option value="dark">{t("Dark", "Тёмная")}</option>
                </select>
              </label>
            </Dialog>
          )}
        </main>
      </FluentProvider>
    </Language.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
