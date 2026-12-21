import { useState, type DragEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Download, FileSpreadsheet } from "lucide-react";
import { api, errorText } from "../../api";
import { Drawer, Tag } from "./parts";
import { downloadCsv, matchRows, readTableFile } from "./table-file";
import type { Detail, RegisterInfo, RegisterKey, SaveResult } from "./types";

type Checked = { row: number; action: "create" | "update" | "same" | "error"; key?: string; name?: string; detail?: Detail[]; errors?: string[] };
type Result = { totals: Record<Checked["action"], number>; rows: Checked[] };
type Loaded = { name: string; rows: Array<Record<string, string>>; lines: number[]; unknown: string[]; result: Result };

const LABEL = { create: "New", update: "Changed", same: "No change", error: "Error" } as const;
const TONE = { create: "green", update: "gold", same: "line", error: "red" } as const;

export function BulkUpload({ register, info, title, onDone, onClose }: { register: RegisterKey; info: RegisterInfo; title: string; onDone: (result: SaveResult["change"], count: number) => void; onClose: () => void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const path = `/api/crud/v1/admin/registers/${register}/bulk`;
  const { totals, rows: checked } = loaded?.result || { totals: { create: 0, update: 0, same: 0, error: 0 }, rows: [] };
  const ready = totals.create + totals.update;

  const send = useMutation({
    mutationFn: () => {
      const good = new Set(checked.filter((row) => row.action === "create" || row.action === "update").map((row) => row.row));
      return api<SaveResult>(path, { method: "POST", body: JSON.stringify({ commit: true, fileName: loaded!.name, rows: loaded!.rows.filter((_row, index) => good.has(index + 1)) }) });
    },
    onSuccess: ({ change }) => onDone(change, ready),
    onError: (err) => setProblem(errorText(err)),
  });

  async function open(file?: File) {
    if (!file) return;
    setProblem("");
    setLoaded(null);
    setBusy(true);
    try {
      const cells = await readTableFile(file);
      const { rows, lines, missing, unknown } = matchRows(cells, info.columns);
      if (missing.length) return setProblem(`The file has no column for ${missing.join(", ")}. Use the headings in the sample file.`);
      if (!rows.length) return setProblem("The file has headings but no rows.");
      const result = await api<Result>(path, { method: "POST", body: JSON.stringify({ rows }) });
      setLoaded({ name: file.name, rows, lines, unknown, result });
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      setProblem(code === "bad_type" ? "Choose a CSV or Excel (.xlsx) file. Save an older .xls file as .xlsx first." : code === "not_xlsx" ? "This Excel file could not be read. Save it again as .xlsx or CSV." : errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const drop = (event: DragEvent) => { event.preventDefault(); setOver(false); void open(event.dataTransfer.files[0]); };
  const order = { error: 0, create: 1, update: 2, same: 3 };

  return (
    <Drawer title={title} wide onClose={onClose}>
      <div className="md-form">
        {!loaded ? (
          <>
            <label className={`md-drop ${over ? "over" : ""}`} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
              <FileSpreadsheet size={26} aria-hidden="true" />
              <b>{busy ? "Checking the file…" : "Choose a CSV or Excel file"}</b>
              <span>or drop it here. Nothing is saved until you confirm.</span>
              <input type="file" accept=".csv,.xlsx" disabled={busy} onChange={(event) => { void open(event.target.files?.[0]); event.target.value = ""; }} />
            </label>
            <div className="md-columns">
              <header><b>Columns</b><button type="button" className="md-btn sm" onClick={() => downloadCsv(`${register}-sample`, info.columns.map((column) => column.label), [info.columns.map((column) => column.sample)])}><Download size={14} aria-hidden="true" /> Sample file</button></header>
              <table>
                <thead><tr><th>Heading</th><th>Needed</th><th>Example</th></tr></thead>
                <tbody>{info.columns.map((column) => <tr key={column.key}><td>{column.label}</td><td>{column.required ? "Yes" : "Optional"}</td><td>{column.options ? column.options.join(", ") : column.sample}</td></tr>)}</tbody>
              </table>
            </div>
          </>
        ) : (
          <>
            <div className="md-found"><div><b>{loaded.name}</b><small>{loaded.rows.length} rows read</small></div><button type="button" className="md-text" onClick={() => { setLoaded(null); setProblem(""); }}>Choose another file</button></div>
            <p className="md-bar">{(Object.keys(LABEL) as Array<keyof typeof LABEL>).filter((key) => totals[key]).map((key) => <Tag key={key} tone={TONE[key]}>{totals[key]} {LABEL[key].toLowerCase()}</Tag>)}</p>
            {loaded.unknown.length ? <p className="md-hint">Ignored columns: {loaded.unknown.join(", ")}</p> : null}
            <div className="md-scroll md-review">
              <table>
                <thead><tr><th>Line</th><th>Result</th><th>Row</th><th>What happens</th></tr></thead>
                <tbody>
                  {[...checked].sort((a, b) => order[a.action] - order[b.action] || a.row - b.row).map((row) => (
                    <tr key={row.row} className={row.action === "error" ? "bad" : ""}>
                      <td>{loaded.lines[row.row - 1]}</td>
                      <td><Tag tone={TONE[row.action]}>{LABEL[row.action]}</Tag></td>
                      <td>{row.key || Object.values(loaded.rows[row.row - 1]).filter(Boolean).slice(0, 2).join(" · ") || "—"}</td>
                      <td>{row.errors ? row.errors.join(". ") : row.action === "create" ? row.name : row.action === "update" ? row.detail?.map((item) => `${item.label}: ${item.from} → ${item.to}`).join("; ") : "Already the same"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {problem ? <p className="md-problem" role="alert">{problem}</p> : null}
        {loaded ? (
          <div className="md-actions">
            <small>{totals.error ? `${totals.error} ${totals.error === 1 ? "row has an error and is" : "rows have errors and are"} left out. ` : ""}{info.approver ? `${info.approver} approves the file as one request.` : ""}</small>
            <button type="button" className="md-btn primary" disabled={!ready || send.isPending} onClick={() => { setProblem(""); send.mutate(); }}>{ready ? `${info.approver ? "Send" : "Save"} ${ready} ${ready === 1 ? "row" : "rows"}${info.approver ? " for approval" : ""}` : "Nothing to save"}</button>
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}
