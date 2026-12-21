import { useEffect, useRef, useState, type ReactNode } from "react";
import { useToast } from "../../lib/toast";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, LayoutGrid, Search, Table2, X } from "lucide-react";
import { api, downloadFile, errorText } from "../../api";
import type { Officer } from "./types";

export function fmtDate(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00+05:30` : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

export function today() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

export function daysLeft(date: string) {
  return Math.round((Date.parse(date) - Date.parse(today())) / 86_400_000);
}

export function Tag({ children, tone = "line" }: { children: ReactNode; tone?: "line" | "green" | "gold" | "red" }) {
  return <span className={`md-tag ${tone === "gold" ? "" : tone}`}>{children}</span>;
}

export const YesNo = ({ value }: { value: boolean }) => <Tag tone={value ? "green" : "line"}>{value ? "Yes" : "No"}</Tag>;

export function Who({ name, sub }: { name: string; sub?: string | null }) {
  const parts = name.split(/\s+/).filter((part) => /[A-Za-z]/.test(part));
  const letter = (part: string) => (part.match(/[A-Za-z]/) || ["•"])[0].toUpperCase();
  const initials = parts.length === 0 ? "•" : parts.length === 1 ? letter(parts[0]) : letter(parts[0]) + letter(parts[parts.length - 1]);
  return <span className="md-who"><i aria-hidden="true">{initials}</i><span><b>{name}</b>{sub ? <small>{sub}</small> : null}</span></span>;
}

export function Stats({ items }: { items: Array<[number, string]> }) {
  return <div className="md-stats">{items.map(([n, label]) => <div key={label} className="md-stat"><span>{label}</span><b>{n}</b></div>)}</div>;
}

export function SearchBox({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return <label className="md-search"><Search size={14} aria-hidden="true" /><input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={label} aria-label={label} /></label>;
}

/** Cards or table, remembered for each register in this browser. */
export function useView(key: string, start: "cards" | "table") {
  const name = `md-view-${key}`;
  const [view, setView] = useState<"cards" | "table">(() => {
    try {
      const kept = localStorage.getItem(name);
      return kept === "cards" || kept === "table" ? kept : start;
    } catch {
      return start;
    }
  });
  const change = (next: "cards" | "table") => {
    setView(next);
    try { localStorage.setItem(name, next); } catch { /* the choice lasts until the page closes */ }
  };
  return [view, change] as const;
}

export function ViewToggle({ view, onChange }: { view: "cards" | "table"; onChange: (view: "cards" | "table") => void }) {
  return (
    <div className="md-view icons" role="group" aria-label="View">
      <button type="button" className={view === "cards" ? "on" : ""} aria-pressed={view === "cards"} aria-label="Cards" title="Cards" onClick={() => onChange("cards")}><LayoutGrid size={16} aria-hidden="true" /></button>
      <button type="button" className={view === "table" ? "on" : ""} aria-pressed={view === "table"} aria-label="Table" title="Table" onClick={() => onChange("table")}><Table2 size={16} aria-hidden="true" /></button>
    </div>
  );
}

export type TabItem = { id: string; label: string; count?: number; title?: string; icon?: ReactNode; sub?: string };

export function Tabs({ items, value, onChange, label, look = "tabs" }: { look?: "tabs" | "chips" | "toggle" | "seg"; items: TabItem[]; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <div className={look === "chips" ? "md-chips" : look === "toggle" ? "md-view" : look === "seg" ? `md-seg ${items.length > 6 ? "wide" : ""}` : "md-tabs"} role="group" aria-label={label}>
      {items.map((item) => (
        <button key={item.id} type="button" title={item.title} aria-pressed={value === item.id} className={value === item.id ? "on" : ""} onClick={() => onChange(item.id)}>
          {item.icon ? <span className="md-ico" aria-hidden="true">{item.icon}</span> : null}
          {item.sub ? <span className="md-seg-text"><span>{item.label}</span><small>{item.sub}</small></span> : item.label}
          {item.count == null ? null : <b>{item.count}</b>}
        </button>
      ))}
    </div>
  );
}

/** Headline figures, each with its icon; a tile with `onClick` opens its register. */
export function StatTiles({ items }: { items: Array<{ label: string; value: number | string; icon: ReactNode; note?: string; onClick?: () => void }> }) {
  return (
    <div className="md-stats">
      {items.map((item) => {
        const body = <><span className="md-stat-text"><span>{item.label}</span><b>{item.value}</b>{item.note ? <small>{item.note}</small> : null}</span><i aria-hidden="true">{item.icon}</i></>;
        return item.onClick ? <button key={item.label} type="button" className="md-stat" onClick={item.onClick}>{body}</button> : <div key={item.label} className="md-stat">{body}</div>;
      })}
    </div>
  );
}

/** A count with a thin bar against the largest in the list. */
export function Meter({ value, max, children }: { value: number; max: number; children: ReactNode }) {
  return <span className="md-meter"><span>{children}</span><i aria-hidden="true"><i style={{ width: `${max ? Math.max(value ? 4 : 0, Math.round((value / max) * 100)) : 0}%` }} /></i></span>;
}

const fileTitle = (file: string) => file.charAt(0).toUpperCase() + file.slice(1).replace(/-/g, " ");

export type Column<T> = { head: string; value?: (row: T) => string | number | null; cell?: (row: T) => ReactNode; className?: string };

/** Excel and PDF of the rows on screen, with the filters and the order applied. */
export function ExportButtons({ title, headers, rows }: { title: string; headers: string[]; rows: () => unknown[][] }) {
  const toast = useToast();
  const [busy, setBusy] = useState("");
  async function run(format: "xlsx" | "pdf") {
    setBusy(format);
    try {
      await downloadFile("/api/crud/v1/pcc/export", `${title}.${format}`, { format, title, headers, rows: rows() });
    } catch (err) {
      toast.push(errorText(err), undefined, "critical");
    } finally {
      setBusy("");
    }
  }
  return (
    <>
      <button type="button" className="md-btn sm" disabled={Boolean(busy)} onClick={() => void run("xlsx")}><FileSpreadsheet size={14} aria-hidden="true" /> {busy === "xlsx" ? "Preparing…" : "Export Excel"}</button>
      <button type="button" className="md-btn sm" disabled={Boolean(busy)} onClick={() => void run("pdf")}><FileText size={14} aria-hidden="true" /> {busy === "pdf" ? "Preparing…" : "PDF"}</button>
    </>
  );
}

type Density = "compact" | "default" | "roomy";
const DENSITY: Array<[Density, string]> = [["compact", "Compact"], ["default", "Default"], ["roomy", "Roomy"]];

function pageList(current: number, pages: number) {
  const want = new Set([1, pages, current - 1, current, current + 1].filter((n) => n >= 1 && n <= pages));
  const out: Array<number | "…"> = [];
  let last = 0;
  for (const n of [...want].sort((a, b) => a - b)) {
    if (n - last > 1) out.push("…");
    out.push(n);
    last = n;
  }
  return out;
}

/** `title` names the table; leave it out where the page heading already does. */
export function Sheet<T extends { id: number }>({ title, file, unit, rows, columns, empty, tools, rowClass, sortable = true, numbered = true }: {
  title?: string; file: string; unit: [string, string]; rows: T[]; columns: Column<T>[]; empty: string; tools?: ReactNode; rowClass?: (row: T) => string; sortable?: boolean; numbered?: boolean;
}) {
  const [page, setPage] = useState(1);
  const [per, setPer] = useState(10);
  const [density, setDensity] = useState<Density>(() => {
    try { return (localStorage.getItem("md-density") as Density) || "default"; } catch { return "default"; }
  });
  const [sort, setSort] = useState<{ index: number; dir: 1 | -1 } | null>(null);
  const by = sort ? columns[sort.index]?.value : undefined;
  const sorted = by && sort
    ? [...rows].sort((a, b) => {
        const left = by(a) ?? "";
        const right = by(b) ?? "";
        return (typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" })) * sort.dir;
      })
    : rows;
  const pages = Math.max(1, Math.ceil(sorted.length / per));
  const current = Math.min(page, pages);
  const start = (current - 1) * per;
  const slice = sorted.slice(start, start + per);
  const named = columns.filter((column) => column.value);
  const dense = (next: Density) => {
    setDensity(next);
    try { localStorage.setItem("md-density", next); } catch { /* lasts for this page */ }
  };
  return (
    <section className={`md-sheet ${density}`}>
      <header>
        <h2>{title}<span className="md-pill">{rows.length} {rows.length === 1 ? unit[0] : unit[1]}</span></h2>
        <div className="md-bar">
          {tools}
          {rows.length ? <ExportButtons title={title || fileTitle(file)} headers={named.map((column) => column.head)} rows={() => sorted.map((row) => named.map((column) => column.value!(row)))} /> : null}
        </div>
      </header>
      {rows.length ? (
        <>
          <div className="md-scroll">
            <table>
              <thead>
                <tr>
                  {numbered ? <th className="num">#</th> : null}
                  {columns.map((column, index) => (
                    <th key={column.head || column.className || "action"} className={column.className} aria-sort={sort?.index === index ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                      {column.value && sortable ? (
                        <button type="button" onClick={() => setSort(sort?.index === index ? (sort.dir === 1 ? { index, dir: -1 } : null) : { index, dir: 1 })}>
                          {column.head}
                          {sort?.index !== index ? <ArrowUpDown size={11} aria-hidden="true" /> : sort.dir === 1 ? <ArrowUp size={11} aria-hidden="true" /> : <ArrowDown size={11} aria-hidden="true" />}
                        </button>
                      ) : column.head || <span className="sr-only">{column.className === "pick" ? "Select" : "Actions"}</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>{slice.map((row, index) => <tr key={row.id} className={rowClass?.(row)}>{numbered ? <td className="num">{start + index + 1}</td> : null}{columns.map((column) => <td key={column.head || column.className || "action"} className={column.className}>{column.cell ? column.cell(row) : column.value?.(row) ?? "—"}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <footer>
            <span>Showing {start + 1}–{start + slice.length} of {rows.length}</span>
            <span className="md-foot-tools">
              <span className="md-density" role="group" aria-label="Row size">
                <small>Row size</small>
                {DENSITY.map(([id, name]) => <button key={id} type="button" aria-pressed={density === id} className={density === id ? "on" : ""} onClick={() => dense(id)}>{name}</button>)}
              </span>
              {rows.length > 10 ? <label><small>Rows</small> <select value={per} onChange={(event) => { setPer(Number(event.target.value)); setPage(1); }}>{[10, 25, 50, 100].map((n) => <option key={n}>{n}</option>)}</select></label> : null}
              {pages > 1 ? (
                <span className="md-pages">
                  <button type="button" aria-label="Previous page" disabled={current <= 1} onClick={() => setPage(current - 1)}><ChevronLeft size={14} /></button>
                  {pageList(current, pages).map((n, index) => (n === "…" ? <span key={`gap${index}`} className="gap">…</span> : <button key={n} type="button" aria-current={n === current ? "page" : undefined} className={n === current ? "on" : ""} onClick={() => setPage(n)}>{n}</button>))}
                  <button type="button" aria-label="Next page" disabled={current >= pages} onClick={() => setPage(current + 1)}><ChevronRight size={14} /></button>
                </span>
              ) : null}
            </span>
          </footer>
        </>
      ) : <p className="md-empty">{empty}</p>}
    </section>
  );
}

export function Drawer({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const node = panel.current;
    (node?.querySelector<HTMLElement>(".md-drawer-body input, .md-drawer-body select, .md-drawer-body textarea, .md-drawer-body button") || node)?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
      if (event.key !== "Tab" || !node) return;
      const stops = [...node.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href]")].filter((item) => !item.hasAttribute("disabled") && item.offsetParent !== null);
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); before?.focus?.(); };
  }, []);
  return (
    <div className="md-mask">
      <button type="button" className="md-mask-hit" tabIndex={-1} aria-label="Close panel" onClick={onClose} />
      <aside ref={panel} tabIndex={-1} className={`md-drawer ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby="md-drawer-title">
        <header><h2 id="md-drawer-title">{title}</h2><button type="button" onClick={onClose} aria-label="Close"><X size={18} /></button></header>
        <div className="md-drawer-body">{children}</div>
      </aside>
    </div>
  );
}

/** Finds an officer in the employee master by CPF. The name is never typed. */
export function OfficerPicker({ label, value, onChange, required, start }: {
  label: string; value: string | null; onChange: (cpf: string | null, officer: Officer | null) => void; required?: boolean; start?: { name: string; cpf: string } | null;
}) {
  const [cpf, setCpf] = useState("");
  const [found, setFound] = useState<{ name: string; cpf: string; designation?: string | null; place?: string | null } | null>(start && value ? start : null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function fetchOfficer() {
    const term = cpf.trim();
    if (!term) return setProblem("Enter the CPF number first.");
    setBusy(true);
    setProblem("");
    try {
      const { data } = await api<{ data: Officer }>(`/api/crud/v1/admin/officers/${encodeURIComponent(term)}`);
      setFound(data);
      setCpf("");
      onChange(data.cpf, data);
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className="md-officer">
      <legend>{label}{required ? <em> *</em> : null}</legend>
      {found && value ? (
        <div className="md-found">
          <Who name={found.name} sub={[`CPF ${found.cpf}`, found.designation, found.place].filter(Boolean).join(" · ")} />
          <button type="button" className="md-text" onClick={() => { setFound(null); onChange(null, null); }}>{required ? "Change" : "Remove"}</button>
        </div>
      ) : (
        <div className="md-fetch">
          <input inputMode="numeric" value={cpf} placeholder="CPF number" aria-label={`${label}, CPF number`} onChange={(event) => setCpf(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void fetchOfficer(); } }} />
          <button type="button" className="md-btn" disabled={busy} onClick={() => void fetchOfficer()}>{busy ? "Fetching…" : "Fetch from SAP"}</button>
        </div>
      )}
      {problem ? <p className="md-problem" role="alert">{problem}</p> : null}
    </fieldset>
  );
}
