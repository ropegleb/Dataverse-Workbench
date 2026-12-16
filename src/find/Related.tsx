import {
  BranchFork20Regular,
  Edit16Regular,
  TableColumnAdd20Regular,
} from "@fluentui/react-icons";
import { Help, Picker, useDecision, useT, type Option } from "../ui";
import { identifier, type Relation } from "../types";
import type { Props } from "./Builder";
import {
  group,
  key,
  links,
  linkUsage,
  type Group,
  type Link,
  type Source,
} from "./query";

export function linkLabel(
  p: Pick<Props, "q" | "tables" | "logical" | "meta">,
  l: Link,
) {
  if (p.logical) return l.alias;
  const name = p.tables.find((t) => t.name === l.name)?.label || l.name;
  if (p.q.lookups?.some((x) => x.alias === l.alias)) {
    const field =
      p.meta[p.q.name]?.fields.find((f) => f.name === l.to)?.label || l.to;
    return p.q.lookups.some((x) => x.alias !== l.alias && x.to === l.to)
      ? field + " → " + name
      : field;
  }
  return links(p.q).some(
    (other) => other.name === l.name && other.alias !== l.alias,
  )
    ? name + " (" + l.alias + ")"
    : name;
}

export function Relationship({
  p,
  s,
  link,
}: {
  p: Props;
  s: Source;
  link?: Link;
}) {
  const t = useT(),
    ask = useDecision();
  const { q, tables, meta, change } = p;
  const byName = new Map(tables.map((table) => [table.name, table]));
  const parent = byName.get(s.name);
  const relations = meta[s.name]?.relations || [];
  const tableName = (n: string) => (p.logical ? n : byName.get(n)?.label || n);
  const field = (table: string, name: string) =>
    p.logical
      ? name
      : meta[table]?.fields.find((f) => f.name === name)?.label || name;
  const matches = (r: Relation) =>
    link &&
    r.table === link.name &&
    (r.via
      ? r.via.table === link.via?.table &&
        r.via.left === link.via.left &&
        r.via.right === link.via.right
      : !link.via && r.from === link.from && r.to === link.to);
  const index = relations.findIndex(matches);
  const relation = relations[index];
  const direction = (kind: string) =>
    p.logical
      ? kind
      : kind === "1:N"
        ? t("One to many", "Один ко многим")
        : kind === "N:1"
          ? t("Many to one", "Многие к одному")
          : t("Many to many", "Многие ко многим");
  const options: Option[] = relations.map((r, i) => {
    const table = byName.get(r.table);
    const role = r.via
      ? r.name
      : r.kind === "N:1"
        ? field(s.name, r.to)
        : field(r.table, r.from);
    return [
      String(i),
      table?.label || r.table,
      [
        direction(r.kind),
        role,
        p.logical && r.table,
        p.logical && !r.via && r.name,
      ]
        .filter(Boolean)
        .join(" · "),
      [r.table, r.name, r.kind, r.to, r.from].filter(Boolean).join(" · "),
    ];
  });
  const usage = link && linkUsage(q, link);
  const used = usage && Object.values(usage).some(Boolean);
  const pick = (value: string) => {
    const r = relations[+value];
    if (!r || matches(r)) return;
    const table = byName.get(r.table);
    if (!table || !parent) {
      void ask({
        title: t("Unavailable table", "Таблица недоступна"),
        message: t(
          "Refresh metadata and check your access to this table.",
          "Обновите метаданные и проверьте доступ к таблице.",
        ),
      });
      return;
    }
    if (
      link &&
      r.table !== link.name &&
      (used || link.filter.items.length || link.links.length)
    ) {
      void ask({
        title: t("Relationship in use", "Связь используется в запросе"),
        message: t(
          "Remove its columns, conditions and nested relationships before changing tables, or add a separate relationship.",
          "Чтобы сменить таблицу, сначала уберите её столбцы, условия и вложенные связи. Можно также добавить новую связь отдельно.",
        ),
      });
      return;
    }
    const fields = {
      from: r.from || table.key,
      to: r.to || parent.key,
      via: r.via,
    };
    if (link && r.table === link.name) {
      Object.assign(link, fields);
    } else {
      let n = 1;
      while (links(q).some((l) => l.alias === r.table + n)) n++;
      const next: Link = {
        ...fields,
        name: r.table,
        alias: r.table + n,
        outer: false,
        exists: r.kind !== "N:1",
        links: [],
        filter: group(),
      };
      if (link) s.links[s.links.indexOf(link)] = next;
      else s.links.push(next);
    }
    change();
  };
  const picker = (
    <Picker
      stacked
      icon={<BranchFork20Regular />}
      label={
        link
          ? t("Change relationship", "Изменить связь")
          : t("Related table", "Связанная таблица")
      }
      value={link ? (index < 0 ? tableName(link.name) : String(index)) : ""}
      options={options}
      change={pick}
    />
  );
  if (!link) return picker;
  const l = link;
  const mode = l.exclude
    ? "exclude"
    : l.exists
      ? "exists"
      : l.outer
        ? "outer"
        : "inner";
  const editAlias = async () => {
    const value = await ask({
      title: t("FetchXML alias", "Псевдоним FetchXML"),
      message: t(
        "This name identifies the relationship in FetchXML. Use a unique name with letters A–Z, digits and underscores. Start with a letter or underscore.",
        "Это имя связи в FetchXML. Используйте латинские буквы, цифры и знак _. Начните с буквы или _.",
      ),
      label: t("Relationship alias", "Псевдоним связи"),
      initial: l.alias,
      action: t("Apply", "Применить"),
    });
    if (!value || value === l.alias) return;
    if (!identifier.test(value) || links(q).some((x) => x.alias === value)) {
      void ask({
        title: t(
          "Invalid or duplicate alias",
          "Недопустимый или повторяющийся псевдоним",
        ),
        message: t(
          "The original alias was kept.",
          "Сохранён прежний псевдоним.",
        ),
      });
      return;
    }
    const old = l.alias;
    l.alias = value;
    for (const c of q.columns) if (c.source === old) c.source = value;
    for (const o of q.orders)
      if (o.key.startsWith(old + ".")) o.key = value + o.key.slice(old.length);
    function visit(g: Group) {
      for (const c of g.items)
        if ("items" in c) visit(c);
        else if (c.entity === old) c.entity = l.alias;
    }
    for (const source of [q, ...links(q)]) visit(source.filter);
    change();
  };
  const name = tableName(l.name);
  const parentName = tableName(s.name);
  const description = l.exclude
    ? t(
        `Keep rows in ${parentName} with no matching rows in ${name}.`,
        `Только записи из «${parentName}», для которых нет подходящих записей в «${name}».`,
      )
    : l.exists
      ? t(
          `Keep each row in ${parentName} once if it has a match in ${name}.`,
          `Только записи из «${parentName}» с совпадениями в «${name}», без повторов по этой связи.`,
        )
      : l.outer
        ? t(
            "One row per match. Keep unmatched records with empty related fields.",
            "По строке на совпадение. Если совпадений нет, связанные поля останутся пустыми.",
          )
        : t(
            "One row per match. Records without matches are excluded.",
            "По строке на совпадение. Записи без совпадений не попадут в результат.",
          );
  const count = q.columns.filter((c) => c.source === l.alias).length;
  async function changeMode(next: string) {
    if ((next === "exists" || next === "exclude") && used) {
      if (usage.filters) {
        await ask({
          title: t(
            "This relationship is used in a filter",
            "Связь используется в фильтре",
          ),
          message: t(
            "Remove After join conditions for this table or its nested tables first. Check the result filter and any groups in the main table.",
            "Сначала уберите условия «После связи» для этой или вложенных таблиц. Проверьте фильтр результата под связью и группы условий основной таблицы.",
          ),
        });
        return;
      }
      const aliases = new Set([l, ...links(l)].map((x) => x.alias));
      const removed = q.columns.filter(
        (c) => c.source && aliases.has(c.source),
      );
      const ok = await ask({
        title: t("Remove related columns?", "Убрать связанные столбцы?"),
        message:
          t(
            "Filtering hides the fields of this relationship and its nested tables. These columns and their sorting will be removed from the query.",
            "В этом режиме поля связи и её вложенных таблиц недоступны. Из запроса будут убраны эти столбцы и сортировка по ним.",
          ) +
          " " +
          removed
            .map((c) =>
              field(links(q).find((x) => x.alias === c.source)!.name, c.name),
            )
            .join(", "),
        action: t("Remove and switch", "Убрать и переключить"),
      });
      if (!ok) return;
      q.columns = q.columns.filter((c) => !removed.includes(c));
      q.orders = q.orders.filter(
        (o) =>
          !removed.some((c) => key(c) === o.key) &&
          ![...aliases].some((a) => o.key.startsWith(a + ".")),
      );
    }
    l.outer = next === "outer";
    l.exists = next === "exists";
    l.exclude = next === "exclude";
    change();
  }
  return (
    <>
      <div className="row relationship">
        {picker}
        {relation && (
          <span className="cardinality" title={relation.kind}>
            {direction(relation.kind)}
          </span>
        )}
        <select
          aria-label={t("Related records", "Связанные записи")}
          value={mode}
          onChange={(e) => void changeMode(e.target.value)}
        >
          <option value="exists">
            {t("Has a match · filter only", "Есть совпадение · только фильтр")}
          </option>
          <option value="exclude">{t("No matches", "Нет совпадений")}</option>
          <option value="inner">
            {t("One row per match", "По строке на совпадение")}
          </option>
          <option value="outer">
            {t(
              "All rows, including unmatched",
              "Все записи, даже без совпадений",
            )}
          </option>
        </select>
        <Help
          label={t("How related rows work", "Как учитываются связанные записи")}
        >
          <b>{mode === "exclude" ? "not any" : mode}</b> · {description}{" "}
          {t(
            "Conditions below define which related records count as matches. With no conditions, any related record counts.",
            "Условия ниже определяют, какие связанные записи считать совпадениями. Без условий учитываются все связанные записи.",
          )}
        </Help>
        {!l.exclude && (
          <button
            className="choose-related"
            onClick={() => p.openColumns(l.alias)}
          >
            <TableColumnAdd20Regular />
            {t("Choose columns", "Выбрать столбцы")}
            {count > 0 && " · " + count}
          </button>
        )}
        <button
          className="alias-button"
          aria-label={t("Edit FetchXML alias", "Изменить псевдоним FetchXML")}
          title={t("FetchXML alias", "Псевдоним FetchXML") + " · " + l.alias}
          onClick={editAlias}
        >
          <Edit16Regular />
          {p.logical && l.alias}
        </button>
      </div>
      <div className="relationship-info">
        <span title={relation?.name}>
          {tableName(s.name)} · {field(s.name, l.to)} → {tableName(l.name)} ·{" "}
          {field(l.name, l.from)}
        </span>
        <span>{description}</span>
      </div>
    </>
  );
}
