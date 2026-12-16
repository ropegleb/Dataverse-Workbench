import { useState } from "react";
import {
  CheckmarkCircle16Regular,
  DismissCircle16Regular,
  Open16Regular,
} from "@fluentui/react-icons";
import { recordUrl } from "../form/context";
import { show, read, parseRights, rights } from "./api";
import { compareFields } from "./compareFields";
import {
  Copy,
  Notice,
  Picker,
  useAdmin,
  useLoad,
  DiffTable,
  type Person,
} from "./common";

function useRecord() {
  const { client, lang } = useAdmin();
  const ref = client.env.record!;
  return useLoad(ref.name + ref.id, async (signal) => {
    const table = (await client.tables(lang)).find((t) => t.name === ref.name);
    if (!table) throw Error("404");
    return { table, row: await client.record!(table, ref.id, signal) };
  });
}
export function Access({
  person,
  pick,
}: {
  person: Person;
  pick: (p: Person) => void;
}) {
  const { client, t, lang } = useAdmin();
  const ref = client.env.record!;
  const { data: source, error: sourceError } = useRecord();
  const { data, error } = useLoad(source ? person.id : "", async (signal) => {
    const response = await read(
      client,
      { kind: "access", id: person.id, set: source!.table.set, record: ref.id },
      signal,
    );
    return parseRights(response.AccessRights);
  });
  return (
    <>
      <div className="ad-controls">
        <div className="ad-fixed">
          <small>{t("Current record", "Текущая запись")}</small>
          <strong>
            {(source && show(source.row, source.table.primary)) || ref.id}
          </strong>
        </div>
        <Picker
          label={t("Check access for", "Проверить доступ для")}
          value={person}
          choose={pick}
        />
      </div>
      {!source || !data ? (
        <Notice error={error || sourceError} />
      ) : (
        <div className="ad-scroll">
          <div className="ad-line">
            <span>{t("Record ID", "ID записи")}</span>
            <code>{ref.id}</code>
            <Copy value={ref.id} />
            {show(source.row, "_ownerid_value") && (
              <span>
                {t("Owner", "Владелец")} · {show(source.row, "_ownerid_value")}
              </span>
            )}
          </div>
          <div className="ad-rights">
            {rights.map(([key, , en, ru]) => {
              const yes = data.has(key);
              const na = key === "CreateAccess" && !yes;
              return (
                <div key={key} data-right={key} data-granted={na ? "na" : yes}>
                  <div>
                    <strong>{lang === "ru" ? ru : en}</strong>
                    <small>{key}</small>
                  </div>
                  <b>
                    {na ? (
                      "—"
                    ) : yes ? (
                      <>
                        <CheckmarkCircle16Regular />
                        {t("Allowed", "Разрешено")}
                      </>
                    ) : (
                      <>
                        <DismissCircle16Regular />
                        {t("No access", "Нет доступа")}
                      </>
                    )}
                  </b>
                </div>
              );
            })}
          </div>
          <small>
            {t(
              "Dataverse reports access to this record. Creation is a table privilege. Field security and business rules may impose additional limits.",
              "Dataverse возвращает доступ к этой записи. Создание проверяется на уровне таблицы. Защита полей и бизнес-правила могут дополнительно ограничить изменения.",
            )}
          </small>
        </div>
      )}
    </>
  );
}
export function CompareRecords() {
  const { client, t, lang } = useAdmin();
  const ref = client.env.record!;
  const { data: source, error } = useRecord();
  const [target, choose] = useState<Person>();
  const { data: comparison, error: failed } = useLoad(
    source && target ? target.id : "",
    async (signal) => {
      const { table, row } = source!;
      const [meta, b] = await Promise.all([
        client.meta(ref.name, lang),
        client.record!(table, target!.id, signal),
      ]);
      await client.verify();
      return {
        diff: compareFields(meta.fields, row, b),
        name: show(b, table.primary) || target!.id,
      };
    },
  );
  if (!source) return <Notice error={error} />;
  const { table, row } = source;
  const name = show(row, table.primary) || ref.id;
  return (
    <>
      <div className="ad-controls">
        <div className="ad-fixed">
          <small>{t("Current record", "Текущая запись")}</small>
          <strong>{name}</strong>
        </div>
        <Picker
          label={t("Compare with", "Сравнить с")}
          table={table}
          value={target}
          choose={choose}
          except={ref.id}
        />
        {target && (
          <a
            className="ad-border"
            href={recordUrl(client.env.origin, { ...ref, id: target.id })}
            target="_blank"
            rel="noopener noreferrer"
            title={t("Open record", "Открыть запись")}
          >
            <Open16Regular />
          </a>
        )}
      </div>
      {!target ? (
        <Notice>
          {t(
            "Select another saved record of the same table by name, GUID or URL.",
            "Выберите вторую сохранённую запись той же таблицы по названию, GUID или URL.",
          )}
        </Notice>
      ) : !comparison ? (
        <Notice error={failed} />
      ) : (
        <>
          <small>
            {t(
              "Saved values · Differences use raw values and lookup targets.",
              "Сохранённые данные · Сравниваются исходные значения и типы связанных записей.",
            )}
          </small>
          <DiffTable
            diff={comparison.diff}
            a={name}
            b={comparison.name}
            key={target.id}
          />
        </>
      )}
    </>
  );
}
