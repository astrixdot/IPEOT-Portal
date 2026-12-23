import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api";
import { Card, DeptChip, Empty, Loading, PageHead, Pill, WC_API, categoryTone, fmtShort, useWcContext } from "./wcui";
import { inCycle, type CycleScope, type WcProposalRow } from "./WcDashboard";

type SortKey = "updated" | "number" | "title" | "submitted" | "category" | "stage";

const PAGE_SIZE = 10;

const SORTS: { id: SortKey; label: string }[] = [
  { id: "updated", label: "Recently updated" },
  { id: "number", label: "Proposal number" },
  { id: "title", label: "Title" },
  { id: "submitted", label: "Submitted as" },
  { id: "category", label: "IPEOT category" },
  { id: "stage", label: "Current stage" },
];

export function WcProjectStatus({ embedded = false, onOpen }: { embedded?: boolean; onOpen?: (proposalId: number) => void }) {
  const navigate = useNavigate();
  const ctx = useWcContext();
  const q = useQuery({
    queryKey: ["wc-dashboard"],
    queryFn: () => api<{ fyLabel: string | null; projects: WcProposalRow[]; scope?: CycleScope | null; cycles?: CycleScope[] }>(`${WC_API}/dashboard`),
  });
  const [params] = useSearchParams();
  // "" follows the default: the open AWP cycle, else the latest closed one.
  const [picked, setPicked] = useState(params.get("cycle") || "");
  const cycles = q.data?.cycles || [];
  const year = picked || (q.data?.scope ? String(q.data.scope.cycle_id) : "all");
  const chosen = cycles.find((cycle) => String(cycle.cycle_id) === year) || null;
  const projects = useMemo(() => {
    const all = q.data?.projects || [];
    if (!chosen) return all;
    return all.filter((row) => row.status !== "REJECTED" && inCycle(row, chosen));
  }, [q.data?.projects, chosen]);
  const scopeLabel = chosen ? `${chosen.title}${chosen.is_open ? " · open" : ""}` : "All years";
  const [term, setTerm] = useState("");
  const [submitted, setSubmitted] = useState("all");
  const [category, setCategory] = useState("all");
  const [stage, setStage] = useState("all");
  const [sort, setSort] = useState<SortKey>("updated");
  const [asc, setAsc] = useState(false);
  const [page, setPage] = useState(1);
  const listRef = useRef<HTMLDivElement>(null);
  const wcName = ctx.data?.workCentre?.work_centre_name || "Work centre";

  const submittedOptions = useMemo(() => unique(projects.map((row) => row.submitted_as)), [projects]);
  const categoryOptions = useMemo(() => unique(projects.map((row) => row.final_category)), [projects]);
  const stageOptions = useMemo(() => unique(projects.map((row) => row.stage_label)), [projects]);

  const rows = useMemo(() => {
    const needle = term.trim().toLowerCase();
    const filtered = projects.filter((row) => {
      if (submitted !== "all" && row.submitted_as !== submitted) return false;
      if (category !== "all" && row.final_category !== category) return false;
      if (stage !== "all" && row.stage_label !== stage) return false;
      if (!needle) return true;
      return [row.proposal_no, row.title, row.department_name, row.dept_short, row.type_name, row.submitter_name, row.submitted_as, row.final_category, row.stage_label]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
    const dir = asc ? 1 : -1;
    return filtered.sort((a, b) => dir * compare(a, b, sort));
  }, [projects, term, submitted, category, stage, sort, asc]);

  useEffect(() => {
    setPage(1);
  }, [term, submitted, category, stage, sort, asc, year]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * PAGE_SIZE;
  const visible = rows.slice(start, start + PAGE_SIZE);

  function go(next: number) {
    setPage(next);
    listRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  return (
    <>
      {embedded ? (
null
      ) : (
        <PageHead
          crumbs={[{ label: "Dashboard", to: "/wc" }, { label: wcName }, { label: "Project status" }]}
          title="Project-wise status"
          right={<span className="text-[13px] text-wc-ink2">{scopeLabel} · {projects.length} projects</span>}
        />
      )}
      {!q.data ? (
        <Loading label={q.isError ? "Project status could not be loaded." : "Loading projects…"} />
      ) : (
        <Card
          title={`${scopeLabel} · ${projects.length} projects`}
          className={embedded ? "border-0! shadow-none! rounded-[18px]! ring-1 ring-wc-line-soft" : undefined}
          bodyClass="p-0"
          right={<span>{rows.length ? `${start + 1}–${start + visible.length} of ${rows.length}` : "0 shown"}</span>}
        >
          <div className="flex flex-col gap-3 border-b border-wc-line-soft px-5 py-4">
            <label className="block">
              <span className="sr-only">Search projects</span>
              <input
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="Search proposal number, title, department or officer"
                className="h-10 w-full rounded-full border-0 bg-[#faf6ec] px-4 text-sm text-wc-ink outline-none focus:ring-2 focus:ring-wc-yellow"
              />
            </label>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
              <label className="text-[12px] font-semibold text-wc-ink2">
                AWP cycle
                <select value={year} onChange={(e) => setPicked(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[var(--wc-field-line)] bg-white px-2 text-sm font-medium text-wc-ink">
                  {cycles.map((cycle) => (
                    <option key={cycle.cycle_id} value={String(cycle.cycle_id)}>
                      {cycle.title} · {cycle.is_open ? "Open" : "Closed"}
                    </option>
                  ))}
                  <option value="all">All years</option>
                </select>
              </label>
              <Filter label="Submitted as" value={submitted} onChange={setSubmitted} options={submittedOptions} />
              <Filter label="IPEOT category" value={category} onChange={setCategory} options={categoryOptions} />
              <Filter label="Current stage" value={stage} onChange={setStage} options={stageOptions} />
              <label className="text-[12px] font-semibold text-wc-ink2">
                Sort
                <span className="mt-1 flex gap-2">
                  <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="h-10 min-w-0 flex-1 rounded-lg border border-[var(--wc-field-line)] bg-white px-2 text-sm font-medium text-wc-ink">
                    {SORTS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                  <button type="button" onClick={() => setAsc((value) => !value)} className="h-10 rounded-lg border border-[var(--wc-field-line)] bg-white px-3 text-[12px] font-semibold text-wc-ink">
                    {sort === "updated" ? (asc ? "Oldest" : "Newest") : asc ? "A → Z" : "Z → A"}
                  </button>
                </span>
              </label>
            </div>
          </div>
          {rows.length ? (
            <div ref={listRef} className="md-sheet overflow-x-auto">
              <table>
                <thead>
                  <tr className="border-b border-wc-line-soft bg-wc-panel text-[11.5px] tracking-wide text-wc-ink3 uppercase">
                    <th className="px-5 py-2.5 font-semibold">Proposal / project</th>
                    <th className="px-3 py-2.5 font-semibold">Submitted as</th>
                    <th className="px-3 py-2.5 font-semibold">IPEOT category</th>
                    <th className="px-3 py-2.5 font-semibold">Current stage</th>
                    <th className="px-5 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => (
                    <tr key={row.proposal_id} onClick={() => (onOpen ? onOpen(row.proposal_id) : navigate(`/wc/proposals/${row.proposal_id}`))} className="cursor-pointer border-b border-wc-line-soft last:border-0 hover:bg-[#fffcf3]">
                      <td className="px-5 py-3">
                        <p className="font-mono text-[11.5px] font-semibold text-wc-gold">{row.proposal_no}</p>
                        <p className="font-semibold text-wc-ink">{row.title}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-wc-ink2">
                          <DeptChip code={row.department_code} label={row.dept_short} />
                          <span>{row.type_name} · by {row.by_coordinator ? "Coordinator" : row.submitter_name}</span>
                        </p>
                      </td>
                      <td className="px-3 py-3"><Pill tone={row.submitted_as === "AWP" ? "yellow" : "peach"}>{row.submitted_as}</Pill></td>
                      <td className="px-3 py-3"><Pill tone={categoryTone(row.final_category_code, row.final_category)}>{row.final_category}</Pill></td>
                      <td className="px-3 py-3">
                        <Pill tone={row.stage_tone} dot>{row.stage_label}</Pill>
                        <p className="mt-1 text-[11.5px] text-wc-ink3">since {fmtShort(row.stage_since)}</p>
                      </td>
                      <td className="px-5 py-3 text-right"><span className="font-semibold whitespace-nowrap text-wc-gold">View</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-5"><Empty>No project matches that search.</Empty></div>
          )}
          {rows.length > PAGE_SIZE ? (
            <Pager page={current} pageCount={pageCount} onPage={go} />
          ) : null}
        </Card>
      )}
    </>
  );
}

function Pager({ page, pageCount, onPage }: { page: number; pageCount: number; onPage: (page: number) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-wc-line-soft px-5 py-3">
      <p className="text-[12.5px] text-wc-ink2">Page {page} of {pageCount}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <PageButton disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</PageButton>
        {pageWindow(page, pageCount).map((item, index) =>
          item === "…" ? (
            <span key={`gap-${index}`} className="px-1 text-wc-ink3">…</span>
          ) : (
            <PageButton key={item} current={item === page} onClick={() => onPage(item)}>{item}</PageButton>
          ),
        )}
        <PageButton disabled={page >= pageCount} onClick={() => onPage(page + 1)}>Next</PageButton>
      </div>
    </div>
  );
}

function PageButton({ children, onClick, disabled, current }: { children: ReactNode; onClick: () => void; disabled?: boolean; current?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`h-9 min-w-9 rounded-lg border px-2.5 text-[12.5px] font-semibold ${current ? "border-transparent bg-wc-badge text-[#3a2a05]" : "border-[var(--wc-field-line)] bg-white text-wc-ink hover:bg-wc-yellow-soft/60"} disabled:cursor-not-allowed disabled:opacity-40`}
    >
      {children}
    </button>
  );
}

function pageWindow(page: number, pageCount: number): Array<number | "…"> {
  if (pageCount <= 10) return Array.from({ length: pageCount }, (_, index) => index + 1);
  const pages = [1, pageCount, page - 1, page, page + 1].filter((value, index, all) => value >= 1 && value <= pageCount && all.indexOf(value) === index).sort((a, b) => a - b);
  const window: Array<number | "…"> = [];
  for (const value of pages) {
    const previous = window[window.length - 1];
    if (typeof previous === "number" && value - previous > 1) window.push("…");
    window.push(value);
  }
  return window;
}

function Filter({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: string[] }) {
  return (
    <label className="text-[12px] font-semibold text-wc-ink2">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[var(--wc-field-line)] bg-white px-2 text-sm font-medium text-wc-ink">
        <option value="all">All</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );
}


function unique(values: Array<string | null | undefined>) {
  return [...new Set(values.filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b));
}

function compare(a: WcProposalRow, b: WcProposalRow, sort: SortKey) {
  if (sort === "updated") return Date.parse(a.stage_since || a.last_submitted_at || a.created_at) - Date.parse(b.stage_since || b.last_submitted_at || b.created_at);
  if (sort === "number") return (a.proposal_no || "").localeCompare(b.proposal_no || "");
  if (sort === "title") return (a.title || "").localeCompare(b.title || "");
  if (sort === "submitted") return a.submitted_as.localeCompare(b.submitted_as);
  if (sort === "category") return a.final_category.localeCompare(b.final_category);
  return a.stage_label.localeCompare(b.stage_label);
}
