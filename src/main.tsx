import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  FluentProvider,
  webLightTheme,
  webDarkTheme,
  Button,
} from "@fluentui/react-components";
import {
  Settings20Regular,
  ArrowRight20Regular,
  Building20Regular,
} from "@fluentui/react-icons";
import { available, tools } from "./registry";
import { Language, Dialog } from "./ui";
import { connect, probe } from "./bridge";
import type { Client, Lang, Env } from "./types";
import "./style.css";
const popup = location.pathname.endsWith("popup.html");
const entries = Object.fromEntries(
  tools.map((tool) => [tool.id, lazy(tool.load)]),
);
const scheme = matchMedia("(prefers-color-scheme:dark)");
async function clientForPage() {
  if (import.meta.env.DEV) return (await import("./fixtures")).demo();
  if (popup)
    return connect(
      await probe(
        (await chrome.tabs.query({ active: true, currentWindow: true }))[0],
      ),
    );
  const key = location.hash.slice(1);
  if (!/^[a-f0-9-]{36}$/.test(key)) throw Error("DISCONNECTED");
  const env = (await chrome.storage.session.get(key))[key] as Env;
  if (!env) throw Error("DISCONNECTED");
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
  const load = () => {
    E("");
    clientForPage()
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
  const items = client ? available(client) : [];
  const id = items.find((i) => i.id === tool)?.id || items[0]?.id;
  const Entry = entries[id];
  const launch = async (id: string) => {
    if (!client) return;
    if (import.meta.env.DEV) {
      location.href = "/index.html?" + id;
      return;
    }
    const key = crypto.randomUUID();
    await chrome.storage.session.set({ [key]: client.env });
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
              items.map((i) => (
                <button key={i.id} className="tool" onClick={() => A(i.id)}>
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
            <section>
              {env}
              {items.map((i) => (
                <button
                  className="primary launch"
                  key={i.id}
                  onClick={() => launch(i.id)}
                >
                  <i.icon />
                  {i.name[lang]}
                  <span className="spacer" />
                  <ArrowRight20Regular />
                </button>
              ))}
            </section>
          ) : (
            <Suspense fallback={<progress />}>
              <Entry client={client} lang={lang} />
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
