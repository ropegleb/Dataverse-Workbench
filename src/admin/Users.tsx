import { useState } from "react";
import { type Row } from "../types";
import { compareEntries, read, rows, show } from "./api";
import {
  DiffTable,
  Facts,
  Notice,
  Picker,
  Search,
  useAdmin,
  useLoad,
  type Person,
} from "./common";
import type { AdminId } from "./tools";

type Part = "profile" | "roles" | "teams" | "privileges";
export function Users({
  compare,
  person,
  pick,
  second,
  other,
  navigate,
}: {
  compare: boolean;
  person: Person;
  pick: (p: Person) => void;
  second?: Person;
  other: (p: Person | undefined) => void;
  navigate: (id: AdminId) => void;
}) {
  const { client, t } = useAdmin();
  const [part, section] = useState<Part>(compare ? "roles" : "profile");
  const [text, search] = useState("");
  const tabs: [Part, string][] = [
    ["profile", t("Profile", "Профиль")],
    ["roles", t("Direct roles", "Личные роли")],
    ["teams", t("Teams", "Команды")],
    ["privileges", t("Privileges", "Привилегии")],
  ];
  const distinct = second && person.id !== second.id;
  const key = [part, person.id, compare ? second?.id : ""].join("/");
  const { data, error } = useLoad(
    compare && !distinct ? "" : key,
    async (signal) => {
      async function load(id: string) {
        const values = new Map<string, string>();
        if (part === "profile") {
          const [p, s] = await Promise.all([
            read(client, { kind: "person", id }, signal),
            read(client, { kind: "settings", id }, signal).catch(() => null),
          ]);
          for (const [label, key] of [
            [t("Full name", "Полное имя"), "fullname"],
            ["Email", "internalemailaddress"],
            [t("Sign-in", "Логин"), "domainname"],
            [t("Job title", "Должность"), "jobtitle"],
            [t("Business unit", "Подразделение"), "_businessunitid_value"],
            [t("Manager", "Руководитель"), "_parentsystemuserid_value"],
            [t("Access mode", "Режим доступа"), "accessmode"],
            ["User ID", "systemuserid"],
            ["Microsoft Entra ID", "azureactivedirectoryobjectid"],
          ])
            values.set(label, show(p, key));
          values.set(
            t("Account", "Учётная запись"),
            p.isdisabled === true
              ? t("Disabled", "Отключена")
              : p.isdisabled === false
                ? t("Enabled", "Активна")
                : "—",
          );
          const unavailable = t("Unavailable", "Недоступно");
          values.set(
            t("UI language (LCID)", "Язык интерфейса (LCID)"),
            s ? show(s, "uilanguageid") : unavailable,
          );
          const zone = s?.timezonecode;
          const name =
            typeof zone === "number"
              ? await read(client, { kind: "timezone", code: zone }, signal)
                  .then((r) => show(rows(r)[0] || {}, "userinterfacename"))
                  .catch(() => "")
              : "";
          values.set(
            t("Time zone", "Часовой пояс"),
            name || String(zone ?? unavailable),
          );
          return values;
        }
        const response = await read(client, { kind: part, id }, signal);
        if (part === "privileges") {
          if (!Array.isArray(response.RolePrivileges)) throw Error("INVALID");
          const groups = new Map<string, Set<string>>();
          for (const r of response.RolePrivileges as Row[]) {
            const label = String(r.PrivilegeName || r.PrivilegeId);
            const depths = groups.get(label) || new Set<string>();
            depths.add(String(r.Depth ?? "—"));
            groups.set(label, depths);
          }
          for (const [name, depths] of [...groups].sort(([a], [b]) =>
            a.localeCompare(b),
          ))
            values.set(name, Array.from(depths).sort().join(", "));
        } else {
          for (const r of rows(response).sort((a, b) =>
            show(a, "name").localeCompare(show(b, "name")),
          )) {
            const unit = show(r, "_businessunitid_value");
            const name = show(r, "name") + (unit ? " · " + unit : "");
            const item = String(part === "roles" ? r.roleid : r.teamid);
            values.set(
              compare
                ? name + " · " + item
                : values.has(name)
                  ? name + " · " + item
                  : name,
              [show(r, "teamtype"), item].filter(Boolean).join(" · "),
            );
          }
        }
        return values;
      }
      const [left, right] = await Promise.all([
        load(person.id),
        compare && second ? load(second.id) : undefined,
      ]);
      await client.verify();
      return { left, right };
    },
  );
  const visible =
    data &&
    [...data.left].filter(([k, v]) =>
      (k + " " + v).toLowerCase().includes(text.toLowerCase()),
    );
  return (
    <>
      <div className="ad-controls">
        <Picker
          label={
            compare
              ? t("First user", "Первый пользователь")
              : t("User", "Пользователь")
          }
          value={person}
          choose={(p) => {
            pick(p);
            if (p.id === second?.id) other(undefined);
          }}
        />
        {compare ? (
          <Picker
            label={t("Second user", "Второй пользователь")}
            value={distinct ? second : undefined}
            choose={other}
            except={person.id}
          />
        ) : (
          <>
            <button className="ad-border" onClick={() => navigate("users")}>
              {t("Compare", "Сравнить")}
            </button>
            {client.env.record?.id && (
              <button className="ad-border" onClick={() => navigate("access")}>
                {t("Check access", "Проверить доступ")}
              </button>
            )}
          </>
        )}
      </div>
      <div className="ad-tabs">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            aria-pressed={part === id}
            data-part={id}
            onClick={() => {
              section(id);
              search("");
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {part === "privileges" && (
        <small>
          {t(
            "Includes team privileges. Dataverse reports inherited team depth as Basic here. Check record access separately.",
            "Включая права команд. В этом отчёте Dataverse показывает для унаследованных прав уровень Basic. Доступ к записи проверяется отдельно.",
          )}
        </small>
      )}
      {compare && !distinct ? (
        <Notice>
          {t(
            "Choose a second user to compare.",
            "Выберите второго пользователя для сравнения.",
          )}
        </Notice>
      ) : !data ? (
        <Notice error={error} />
      ) : data.right && second ? (
        <DiffTable
          key={key}
          membership={part === "roles" || part === "teams" ? part : undefined}
          diff={compareEntries(data.left, data.right).map((d) =>
            part === "roles" || part === "teams"
              ? { ...d, label: d.key.split(" · ").slice(0, -1).join(" · ") }
              : d,
          )}
          a={person.name}
          b={second.name}
        />
      ) : (
        <>
          {part !== "profile" && (
            <div className="ad-controls">
              <Search
                value={text}
                set={search}
                label={t("Filter list", "Поиск по списку")}
              />
              <small>
                {visible?.length} / {data.left.size}
              </small>
            </div>
          )}
          <div className="ad-scroll">
            {visible?.length ? (
              <Facts items={visible} />
            ) : (
              <Notice>{t("No items found", "Ничего не найдено")}</Notice>
            )}
          </div>
        </>
      )}
    </>
  );
}
