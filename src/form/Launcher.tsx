import { adminTools, needsRecord } from "../admin/tools";
import { useEffect, useState } from "react";
import {
  ArrowLeft20Regular,
  Code20Regular,
  Eraser20Regular,
  LockOpen20Regular,
  PersonSwap20Regular,
  NumberSymbol20Regular,
  Link20Regular,
  Copy16Regular,
  Checkmark16Regular,
} from "@fluentui/react-icons";
import { tools } from "../registry";
import type { Acting, Client, Delegate, Lang, RecordRef } from "../types";
import { useT } from "../ui";
import { formAction, recordUrl, type FormState, type Action } from "./context";
import { changeDelegation } from "./delegation";
import { explainDelegation } from "./delegationError";

// tabs.reload resolves before the replacement document can answer WhoAmI.
async function refreshSource(tab: number) {
  await new Promise<void>((resolve) => {
    function finish() {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }
    function listener(id: number, change: chrome.tabs.OnUpdatedInfo) {
      if (id === tab && change.status === "complete") finish();
    }
    const timer = setTimeout(finish, 15000);
    chrome.tabs.onUpdated.addListener(listener);
    chrome.tabs.reload(tab, { bypassCache: true }).catch(finish);
  });
}
type Props = {
  client: Client;
  lang: Lang;
  launch: (id: string, record?: RecordRef) => Promise<void>;
  refresh: () => void;
};
export function DelegationBar({
  tab,
  actor,
  refresh,
  client,
}: {
  tab: number;
  actor: Acting;
  refresh?: () => void;
  client?: Client;
}) {
  const t = useT();
  const [busy, lock] = useState(false),
    [failed, fail] = useState(false);
  async function stop() {
    lock(true);
    try {
      const form = client ? await formAction(client).catch(() => null) : null;
      await changeDelegation({ op: "stop", tab });
      if (client && !form?.dirty) await refreshSource(tab);
      refresh?.();
    } catch {
      fail(true);
      lock(false);
    }
  }
  return (
    <div className="acting row" role="status">
      <PersonSwap20Regular />
      <strong>
        {t("Acting as", "От имени")} {actor.name}
      </strong>
      {refresh && (
        <button disabled={busy} onClick={stop}>
          {failed
            ? t("Retry stop", "Повторить остановку")
            : t("Stop", "Остановить")}
        </button>
      )}
    </div>
  );
}
function SwitchUser({
  client,
  refresh,
  back,
}: {
  client: Client;
  refresh: () => void;
  back: () => void;
}) {
  const t = useT();
  const [term, search] = useState(""),
    [people, setPeople] = useState<Delegate[]>(),
    [person, choose] = useState<Delegate>(),
    [error, fail] = useState(""),
    [detail, showDetail] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    if (person) return;
    fail("");
    setPeople(undefined);
    const controller = new AbortController();
    const timer = setTimeout(
      () =>
        client.users!(term, controller.signal)
          .then((list) => {
            if (!controller.signal.aborted) setPeople(list);
          })
          .catch(() => {
            if (!controller.signal.aborted)
              fail(
                t(
                  "Cannot read users. Check access to the Users table.",
                  "Не удалось получить список. Проверьте доступ к таблице пользователей.",
                ),
              );
          }),
      220,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, client, person]);
  async function start() {
    if (!person) return;
    lock(true);
    fail("");
    showDetail("");
    try {
      const form = await formAction(client);
      if (form?.dirty) throw Error("DIRTY");
      await client.verify();
      await changeDelegation({
        op: "start",
        tab: client.env.tab,
        user: person,
        org: client.env.org,
        owner: client.env.user,
        origin: client.env.origin,
      });
      await refreshSource(client.env.tab);
      refresh();
    } catch (e) {
      const { text, diagnostic } = explainDelegation((e as Error).message, t);
      fail(text);
      showDetail(diagnostic);
      lock(false);
    }
  }
  return (
    <div className="switch-user">
      <div className="row">
        <button
          aria-label={t("Back", "Назад")}
          disabled={busy}
          onClick={() => {
            if (person) {
              choose(undefined);
              showDetail("");
              fail("");
            } else back();
          }}
        >
          <ArrowLeft20Regular />
        </button>
        <strong>{t("Impersonate a user", "Действовать от имени")}</strong>
      </div>
      {person ? (
        <>
          <div className="selected-person">
            <strong>{person.name}</strong>
            <div>{person.email || person.id}</div>
          </div>
          <p>
            {t(
              "This tab will reload. Dataverse Web API requests here, including edits and saves, will run as the selected user. Save any open Workbench queries first.",
              "Вкладка перезагрузится. Запросы Web API в ней, включая сохранение изменений, пойдут от имени выбранного пользователя. Заранее сохраните открытые запросы Workbench.",
            )}
          </p>
          <p>
            {t(
              "Requires the Act on Behalf of Another User privilege. Stop from this menu.",
              "Требуется право действовать от имени другого пользователя. Остановить режим можно в этом меню.",
            )}
          </p>
          <button className="primary" disabled={busy} onClick={start}>
            {busy
              ? t("Verifying…", "Проверяем…")
              : t("Start and reload", "Включить и обновить вкладку")}
          </button>
        </>
      ) : (
        <>
          <input
            autoFocus
            type="search"
            maxLength={100}
            value={term}
            onChange={(e) => search(e.target.value)}
            placeholder={t(
              "Search by name or email",
              "Поиск по имени или почте",
            )}
          />
          <div className="people">
            {people?.map((user) => (
              <button key={user.id} onClick={() => choose(user)}>
                <strong>{user.name}</strong>
                <small>{user.email || user.id}</small>
              </button>
            ))}
            {!error && !people?.length && (
              <p>
                {people
                  ? t("No matching users", "Никого не нашли")
                  : t("Loading…", "Загрузка…")}
              </p>
            )}
          </div>
        </>
      )}
      {error && (
        <div className="delegation-error" role="alert">
          {error}
          {detail && <code>{detail}</code>}
        </div>
      )}
    </div>
  );
}
export function Launcher({ client, lang, launch, refresh }: Props) {
  const t = useT();
  const [admin, setAdmin] = useState(false);
  const [form, setForm] = useState<FormState | null>(),
    [panel, open] = useState<"main" | "id" | "user">("main"),
    [note, tell] = useState(""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    formAction(client)
      .then(setForm)
      .catch(() => setForm(null));
  }, [client]);
  const hint =
    form === undefined
      ? t("Checking form…", "Проверяем форму…")
      : !form
        ? t(
            "Open a record to use form tools.",
            "Откройте запись, чтобы работать с формой.",
          )
        : !form.id
          ? t(
              "Save the record for ID, URL and field values.",
              "Сохраните запись для доступа к ID, URL и значениям.",
            )
          : !form.ready
            ? t(
                "This form does not provide the form API.",
                "У этой формы нет доступа к API полей.",
              )
            : form.god
              ? t(
                  "God Mode is on. Click it again to restore the form.",
                  "God Mode включён. Нажмите ещё раз для отмены.",
                )
              : t(
                  "Changes to the form last until reload.",
                  "Изменения формы действуют до перезагрузки.",
                );
  async function run(work: () => Promise<void>) {
    lock(true);
    tell("");
    fail("");
    try {
      await work();
    } catch {
      fail(
        t(
          "Action failed. Reopen the menu on the current record.",
          "Не удалось выполнить действие. Откройте меню заново на текущей записи.",
        ),
      );
    } finally {
      lock(false);
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      tell(t("Copied to clipboard", "Скопировано в буфер обмена"));
    } catch {
      fail(t("Clipboard unavailable", "Нет доступа к буферу обмена"));
    }
  }
  function act(action: Action) {
    void run(async () => {
      const next = await formAction(client, action, form || undefined, lang);
      if (!next) throw Error();
      setForm(next);
      tell(
        !next.changed
          ? t("No applicable controls", "Нет подходящих элементов")
          : action === "god"
            ? next.god
              ? t(
                  "God Mode on · Server permissions still apply",
                  "God Mode включён · Права Dataverse сохраняются",
                )
              : t(
                  "Original form settings restored",
                  "Настройки формы восстановлены",
                )
            : next.names
              ? t(
                  "Click a name to copy it",
                  "Нажмите на логическое имя, чтобы скопировать",
                )
              : t("Labels restored", "Подписи восстановлены"),
      );
    });
  }
  if (panel === "user")
    return (
      <SwitchUser client={client} refresh={refresh} back={() => open("main")} />
    );
  return (
    <div className="launcher">
      <div className="env row">
        <span className="dot" />
        <span>{new URL(client.env.origin).hostname}</span>
        {form && <code title={form.name}>{form.name}</code>}
      </div>
      <div className="launcher-tabs">
        {[
          t("Form & search", "Форма и поиск"),
          t("Administration", "Администрирование"),
        ].map((title, i) => (
          <button
            key={title}
            aria-pressed={admin === !!i}
            onClick={() => {
              setAdmin(!!i);
              open("main");
              fail("");
              tell("");
            }}
          >
            {title}
          </button>
        ))}
      </div>
      {admin ? (
        <div className="admin-tiles">
          {adminTools.map(({ id, icon: Icon, en, ru }) => (
            <button
              key={id}
              data-tool={id}
              disabled={busy || (needsRecord(id) && !form?.id)}
              onClick={() =>
                run(() =>
                  launch(
                    id,
                    form?.id
                      ? { name: form.name, id: form.id, app: form.app }
                      : undefined,
                  ),
                )
              }
            >
              <Icon />
              {t(en, ru)}
            </button>
          ))}
        </div>
      ) : (
        <div className="tiles">
          {tools.map(({ id, name, icon: Icon }) => (
            <button
              key={id}
              className={id === "find" ? "launch" : ""}
              disabled={
                busy ||
                (id === "fields" && !form?.id) ||
                (id === "options" && !form)
              }
              onClick={() =>
                run(() =>
                  launch(
                    id,
                    form && id !== "find"
                      ? { name: form.name, id: form.id, app: form.app }
                      : undefined,
                  ),
                )
              }
            >
              <Icon />
              {name[lang]}
            </button>
          ))}
          <button
            disabled={busy || !form?.ready || form.names}
            aria-pressed={!!form?.names}
            onClick={() => act("names")}
          >
            <Code20Regular />
            {t("Logical names", "Логические имена")}
          </button>
          <button disabled={busy || !form?.names} onClick={() => act("clear")}>
            <Eraser20Regular />
            {t("Clear names", "Скрыть имена")}
          </button>
          <button
            className="unlock"
            title={t(
              "Show hidden controls, unlock permitted fields and relax required fields locally. Click again to undo.",
              "Показать скрытые элементы, разблокировать доступные поля и снять обязательность на форме. Повторное нажатие отменит изменения.",
            )}
            disabled={busy || !form?.ready}
            aria-pressed={!!form?.god}
            onClick={() => act("god")}
          >
            <LockOpen20Regular />
            God Mode
          </button>
          <button
            disabled={busy || !form?.id}
            onClick={() => run(() => copy(recordUrl(client.env.origin, form!)))}
          >
            <Link20Regular />
            {t("Copy URL", "Скопировать URL")}
          </button>
          <button
            disabled={busy || !form?.id}
            aria-expanded={panel === "id"}
            onClick={() => {
              open(panel === "id" ? "main" : "id");
              tell("");
              fail("");
            }}
          >
            <NumberSymbol20Regular />
            {t("Record ID", "ID записи")}
          </button>
          <button
            disabled={busy || !!client.env.acting || !client.users}
            onClick={() => {
              open("user");
              tell("");
              fail("");
            }}
            title={t("Impersonate a user", "Имперсонализация")}
          >
            <PersonSwap20Regular />
            {t("Impersonate", "От имени…")}
          </button>
        </div>
      )}
      {panel === "id" && form && (
        <div className="record-id row">
          <code>{form.id}</code>
          <button
            aria-label={t("Copy ID", "Скопировать ID")}
            onClick={() => run(() => copy(form.id))}
          >
            {note ? <Checkmark16Regular /> : <Copy16Regular />}
          </button>
        </div>
      )}
      <div className="launcher-note" role={error ? "alert" : "status"}>
        {error ||
          note ||
          (admin
            ? form?.id
              ? t(
                  "Access and comparison use the open record.",
                  "Права и сравнение доступны для открытой записи.",
                )
              : t(
                  "Open a saved record for access checks and comparison.",
                  "Для проверки прав и сравнения откройте сохранённую запись.",
                )
            : hint)}
      </div>
    </div>
  );
}
