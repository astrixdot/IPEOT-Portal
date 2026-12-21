// Reads the first sheet of a CSV or Excel (.xlsx) file in the browser.
// An .xlsx file is a zip of XML, which current Edge and Chrome can open without a library.

export type Cells = string[][];

export function parseCsv(text: string): Cells {
  const source = text.replace(/^﻿/, "");
  const firstLine = source.slice(0, source.search(/\r?\n|$/));
  const mark = !firstLine.includes(",") && firstLine.includes(";") ? ";" : !firstLine.includes(",") && firstLine.includes("\t") ? "\t" : ",";
  const rows: Cells = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === mark) { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += char;
  }
  if (cell !== "" || row.length) { row.push(cell.replace(/\r$/, "")); rows.push(row); }
  return rows;
}

async function unzip(buffer: ArrayBuffer): Promise<Map<string, () => Promise<string>>> {
  const view = new DataView(buffer);
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("not_xlsx");
  const files = new Map<string, () => Promise<string>>();
  const decoder = new TextDecoder();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = decoder.decode(new Uint8Array(buffer, at + 46, nameLength));
    files.set(name, async () => {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const body = new Uint8Array(buffer, start, size);
      if (method === 0) return decoder.decode(body);
      const stream = new Blob([body]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Response(stream).text();
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return files;
}

const unescape = (text: string) =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

const textOf = (xml: string) => unescape([...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, "").matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((match) => match[1]).join(""));

function columnIndex(ref: string) {
  let index = 0;
  for (const char of ref.replace(/\d+$/, "")) index = index * 26 + char.charCodeAt(0) - 64;
  return index - 1;
}

/** Excel keeps a date as a day count, and only the cell style says it is a date. */
function dateStyles(xml: string) {
  const custom = new Set(
    [...xml.matchAll(/<(?:\w+:)?numFmt\s[^>]*>/g)]
      .filter(([tag]) => /[dy]/i.test((/formatCode="([^"]*)"/.exec(tag)?.[1] || "").replace(/&quot;.*?&quot;|\[[^\]]*\]|\\./g, "")))
      .map(([tag]) => Number(/numFmtId="(\d+)"/.exec(tag)?.[1])),
  );
  const block = /<(?:\w+:)?cellXfs[\s\S]*?<\/(?:\w+:)?cellXfs>/.exec(xml)?.[0] || "";
  return [...block.matchAll(/<(?:\w+:)?xf\s[^>]*>/g)].map(([tag]) => {
    const id = Number(/numFmtId="(\d+)"/.exec(tag)?.[1]);
    return (id >= 14 && id <= 17) || id === 22 || custom.has(id);
  });
}

export async function parseXlsx(buffer: ArrayBuffer): Promise<Cells> {
  const files = await unzip(buffer);
  const read = async (name: string) => (await files.get(name)?.()) || "";
  const book = await read("xl/workbook.xml");
  const rels = await read("xl/_rels/workbook.xml.rels");
  const firstId = /<(?:\w+:)?sheet\s[^>]*?r:id="([^"]+)"/.exec(book)?.[1];
  const rel = [...rels.matchAll(/<Relationship\s[^>]*>/g)].map(([tag]) => tag).find((tag) => tag.includes(`Id="${firstId}"`));
  const target = /Target="([^"]+)"/.exec(rel || "")?.[1] || "worksheets/sheet1.xml";
  const sheet = await read(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  if (!sheet) throw new Error("not_xlsx");
  const shared = [...(await read("xl/sharedStrings.xml")).matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((match) => textOf(match[1]));
  const dates = dateStyles(await read("xl/styles.xml"));
  const epoch = /date1904="(?:1|true)"/.test(book) ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);

  const rows: Cells = [];
  for (const rowMatch of sheet.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const row: string[] = [];
    for (const cell of (rowMatch[2] || "").matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = /\br="([A-Z]+\d+)"/.exec(cell[1])?.[1];
      const type = /\bt="(\w+)"/.exec(cell[1])?.[1];
      const style = Number(/\bs="(\d+)"/.exec(cell[1])?.[1] ?? -1);
      const inner = cell[2] || "";
      const raw = unescape(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(inner)?.[1] || "");
      let value = raw;
      if (type === "s") value = shared[Number(raw)] ?? "";
      else if (type === "inlineStr") value = textOf(inner);
      else if (type === "b") value = raw === "1" ? "Yes" : "No";
      else if (type === "e") value = "";
      else if (!type && raw && dates[style]) value = new Date(epoch + Math.floor(Number(raw)) * 86_400_000).toISOString().slice(0, 10);
      row[ref ? columnIndex(ref) : row.length] = value;
    }
    const number = Number(/\br="(\d+)"/.exec(rowMatch[1])?.[1]) || rows.length + 1;
    rows[number - 1] = Array.from(row, (value) => value ?? "");
  }
  return Array.from(rows, (row) => row ?? []);
}

export async function readTableFile(file: File): Promise<Cells> {
  if (/\.xlsx$/i.test(file.name)) return parseXlsx(await file.arrayBuffer());
  if (/\.(csv|txt)$/i.test(file.name)) return parseCsv(await file.text());
  throw new Error("bad_type");
}

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Matches the heading row to the register's columns, by label or by key. */
export function matchRows(cells: Cells, columns: Array<{ key: string; label: string; required: boolean }>) {
  const head = cells.findIndex((row) => row.some((cell) => cell.trim()));
  if (head < 0) return { rows: [], lines: [], missing: columns.filter((column) => column.required).map((column) => column.label), unknown: [] as string[] };
  const keys = cells[head].map((cell) => columns.find((column) => plain(column.label) === plain(cell) || plain(column.key) === plain(cell))?.key);
  const rows: Array<Record<string, string>> = [];
  const lines: number[] = [];
  cells.slice(head + 1).forEach((row, index) => {
    if (!row.some((cell) => cell.trim())) return;
    const out: Record<string, string> = {};
    keys.forEach((key, column) => { if (key) out[key] = (row[column] || "").trim(); });
    rows.push(out);
    lines.push(head + index + 2);
  });
  return {
    rows,
    lines,
    missing: columns.filter((column) => column.required && !keys.includes(column.key)).map((column) => column.label),
    unknown: cells[head].filter((cell, index) => cell.trim() && !keys[index]),
  };
}

const quote = (value: unknown) => {
  const text = String(value ?? "");
  // A leading =, +, - or @ would run as a formula when the file is opened in Excel.
  const safe = /^[=+\-@\t]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export function downloadCsv(name: string, headers: string[], rows: unknown[][]) {
  const body = [headers, ...rows].map((row) => row.map(quote).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([`﻿${body}`], { type: "text/csv;charset=utf-8" }));
  link.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
