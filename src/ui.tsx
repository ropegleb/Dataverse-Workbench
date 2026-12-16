import {
  createContext,
  useContext,
  useId,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown16Regular,
  Checkmark16Regular,
  Copy16Regular,
  Dismiss20Regular,
  QuestionCircle20Regular,
  Search16Regular,
} from "@fluentui/react-icons";
import type { Lang } from "./types";
export const Language = createContext<Lang>("en");
export function useT() {
  const l = useContext(Language);
  return (en: string, ru: string) => (l === "ru" ? ru : en);
}
export function Help({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const hide = () => setOpen(false);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        hide();
      }
    };
    const outside = (e: PointerEvent) => {
      if (!button.current?.contains(e.target as Node)) hide();
    };
    document.addEventListener("keydown", escape, true);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("keydown", escape, true);
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [open]);
  const pos = open && button.current?.getBoundingClientRect();
  const width = Math.min(innerWidth - 24, 320);
  return (
    <button
      type="button"
      className="help"
      ref={button}
      aria-label={label}
      aria-describedby={open ? id : undefined}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setOpen(true);
      }}
      onPointerLeave={() => {
        if (document.activeElement !== button.current) setOpen(false);
      }}
      onFocus={() => setOpen(true)}
      onClick={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <QuestionCircle20Regular />
      {pos &&
        createPortal(
          <span
            id={id}
            role="tooltip"
            className="hint"
            style={{
              width,
              left: Math.max(
                12,
                Math.min(pos.right - width, innerWidth - width - 12),
              ),
              ...(pos.bottom + 155 < innerHeight
                ? { top: pos.bottom + 5 }
                : { bottom: innerHeight - pos.top + 5 }),
            }}
          >
            {children}
          </span>,
          button.current!.closest("dialog") || document.body,
        )}
    </button>
  );
}
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const t = useT();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLInputElement>("[data-initial]")?.select();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className="row">
          <h2>{title}</h2>
          <span className="spacer" />
          <button aria-label={t("Close", "Закрыть")} onClick={close}>
            <Dismiss20Regular />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
type Decision = {
  label?: string;
  title: string;
  message?: string;
  action?: string;
  initial?: string;
  destructive?: boolean;
};
type Pending = Decision & { finish: (value: string | null) => void };
const Decisions = createContext<(options: Decision) => Promise<string | null>>(
  async () => null,
);
export const useDecision = () => useContext(Decisions);
export function CopyButton({
  text,
  label,
  icon,
}: {
  text: string;
  label: string;
  icon?: ReactNode;
}) {
  const t = useT(),
    ask = useDecision();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const done = t("Copied", "Скопировано");
  return (
    <button
      type="button"
      className="copy-action"
      data-copied={copied}
      aria-label={label}
      title={copied ? done : label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
        } catch {
          await ask({
            title: t("Could not copy", "Не удалось скопировать"),
            message: t(
              "Check clipboard access in your browser and try again.",
              "Проверьте доступ браузера к буферу обмена и повторите попытку.",
            ),
          });
        }
      }}
    >
      {copied ? <Checkmark16Regular /> : (icon ?? <Copy16Regular />)}
      {copied && (
        <span className="visually-hidden" role="status">
          {done}
        </span>
      )}
    </button>
  );
}
export function DecisionProvider({ children }: { children: ReactNode }) {
  const [queue, set] = useState<Pending[]>([]);
  const ask = (options: Decision) =>
    new Promise<string | null>((finish) => {
      set((old) => [...old, { ...options, finish }]);
    });
  const current = queue[0];
  return (
    <Decisions.Provider value={ask}>
      {children}
      {current && (
        <DecisionForm
          request={current}
          done={(value) => {
            set((old) => old.slice(1));
            current.finish(value);
          }}
        />
      )}
    </Decisions.Provider>
  );
}
function DecisionForm({
  request,
  done,
}: {
  request: Pending;
  done: (value: string | null) => void;
}) {
  const t = useT();
  const [value, set] = useState(request.initial ?? "");
  const input = request.initial !== undefined;
  return (
    <Dialog title={request.title} close={() => done(null)}>
      <form
        className="decision"
        onSubmit={(e) => {
          e.preventDefault();
          if (!input || value.trim()) done(input ? value.trim() : "ok");
        }}
      >
        {input && (
          <label>
            {request.label || t("Query name", "Название запроса")}
            <input
              data-initial
              required
              value={value}
              onChange={(e) => set(e.target.value)}
            />
          </label>
        )}
        {request.message && <p>{request.message}</p>}
        <div className="row">
          <span className="spacer" />
          {request.action && (
            <button
              type="button"
              className="bordered"
              onClick={() => done(null)}
            >
              {t("Cancel", "Отмена")}
            </button>
          )}
          <button
            type="submit"
            disabled={input && !value.trim()}
            className={request.destructive ? "primary destructive" : "primary"}
          >
            {request.action || t("OK", "Понятно")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
export type Option = [
  key: string,
  name: string,
  detail?: string,
  keywords?: string,
];
export function Picker({
  label,
  options,
  value,
  change,
  icon,
  placeholder,
  stacked = false,
  disabled,
  sources,
}: {
  label: string;
  options: Option[];
  value: string;
  change: (s: string) => void;
  icon?: ReactNode;
  placeholder?: string;
  stacked?: boolean | "table";
  disabled?: boolean;
  sources?: Option[];
}) {
  const t = useT(),
    ref = useRef<HTMLButtonElement>(null);
  const [open, set] = useState(false),
    [search, query] = useState(""),
    [index, focus] = useState(0);
  const current = options.find((o) => o[0] === value);
  const [source, setSource] = useState("");
  const tableList = stacked === "table";
  const [limit, setLimit] = useState(120);
  const matches = (open ? options : [])
    .filter(
      ([key]) =>
        !sources?.length ||
        (source ? key.startsWith(source + ".") : !key.includes(".")),
    )
    .filter((o) => o.join(" ").toLowerCase().includes(search.toLowerCase()));
  const list = matches.slice(0, limit);
  const pos = ref.current?.getBoundingClientRect();
  const width = Math.min(
    tableList ? 500 : stacked ? 440 : 380,
    innerWidth - 24,
  );
  const above = pos && pos.bottom + 320 > innerHeight && pos.top > 320;
  const select = (s: string) => {
    set(false);
    change(s);
    ref.current?.focus();
  };
  const host = ref.current?.closest("dialog") || document.body;
  return (
    <>
      <button
        ref={ref}
        disabled={disabled}
        aria-label={label}
        aria-expanded={open}
        className="picker"
        title={current?.[1] || value || label}
        onClick={() => {
          query("");
          setLimit(120);
          setSource(value.includes(".") ? value.split(".")[0] : "");
          focus(0);
          set(true);
        }}
      >
        {icon}
        <span>{current?.[1] || value || placeholder || label}</span>
        <ChevronDown16Regular />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            className="back"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) set(false);
            }}
          >
            <div
              className={stacked ? "picklist stacked" : "picklist"}
              style={{
                width,
                left: Math.max(10, Math.min(pos.left, innerWidth - width - 10)),
                ...(above
                  ? { bottom: innerHeight - pos.top + 4 }
                  : { top: pos.bottom + 4 }),
              }}
              onKeyDown={(e) => {
                if (e.target instanceof HTMLSelectElement) return;
                if (e.key === "Escape" || e.key === "Tab") {
                  e.preventDefault();
                  set(false);
                  ref.current?.focus();
                }
                if (e.key === "Enter" && list[index]) {
                  e.preventDefault();
                  select(list[index][0]);
                }
                if (["ArrowDown", "ArrowUp"].includes(e.key)) {
                  e.preventDefault();
                  const n = Math.max(
                    0,
                    Math.min(
                      list.length - 1,
                      index + (e.key === "ArrowDown" ? 1 : -1),
                    ),
                  );
                  focus(n);
                  e.currentTarget
                    .querySelectorAll("button")
                    .item(n)
                    ?.scrollIntoView({ block: "nearest" });
                }
              }}
            >
              {!!sources?.length && (
                <select
                  className="field-source"
                  value={source}
                  aria-label={t("Filter fields from", "Поля для условия")}
                  onChange={(e) => {
                    setSource(e.target.value);
                    query("");
                    focus(0);
                  }}
                >
                  {sources.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
              <label className="row">
                <Search16Regular />
                <input
                  autoFocus
                  placeholder={t("Search", "Поиск")}
                  aria-label={label}
                  value={search}
                  onChange={(e) => {
                    query(e.target.value);
                    setLimit(120);
                    focus(0);
                  }}
                />
              </label>
              <div
                key={search}
                style={
                  tableList
                    ? {
                        maxHeight: Math.min(
                          420,
                          (above ? pos.top : innerHeight - pos.bottom) - 74,
                        ),
                      }
                    : undefined
                }
                onScroll={(e) => {
                  const el = e.currentTarget;
                  if (
                    list.length < matches.length &&
                    el.scrollTop + el.clientHeight >= el.scrollHeight - 100
                  )
                    setLimit(limit + 120);
                }}
              >
                {list.map(([k, n, d, keywords], i) => (
                  <button
                    key={k}
                    title={keywords}
                    className={index === i ? "hot" : ""}
                    onClick={() => select(k)}
                  >
                    <span>{n}</span>
                    {d && <small>{d}</small>}
                  </button>
                ))}
                {!list.length && <p>{t("No matches", "Нет совпадений")}</p>}
              </div>
            </div>
          </div>,
          host,
        )}
    </>
  );
}
export function Menu({
  label,
  children,
}: {
  label: ReactNode;
  children: ReactNode;
}) {
  const [open, set] = useState(false),
    ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) set(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  return (
    <div
      className="menu"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === "Escape") set(false);
      }}
    >
      <button aria-expanded={open} onClick={() => set(!open)}>
        {label}
        <ChevronDown16Regular />
      </button>
      {open && (
        <div className="popover" onClick={() => set(false)}>
          {children}
        </div>
      )}
    </div>
  );
}
