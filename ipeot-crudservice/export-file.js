// Any table on screen as an Excel workbook or a printable PDF.
import { writeZip } from "./pptx.js";
import { pdfText, pdfFile } from "./pdf.js";

const xml = (value) =>
  String(value ?? "")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function columnName(index) {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

export function tableXlsx({ title, headers, rows }) {
  const cell = (value, r, c, style) => {
    const ref = `${columnName(c)}${r}`;
    if (typeof value === "number" && Number.isFinite(value)) return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
    return value == null || value === "" ? "" : `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  };
  const line = (values, r, style) => `<row r="${r}">${values.map((value, c) => cell(value, r, c, style)).join("")}</row>`;
  const widths = headers.map((head, c) => Math.min(60, Math.max(10, String(head).length + 4, ...rows.slice(0, 300).map((row) => String(row[c] ?? "").length + 2))));
  const last = `${columnName(Math.max(0, headers.length - 1))}${rows.length + 1}`;
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${line(headers, 1, 1)}${rows.map((row, i) => line(row, i + 2, 2)).join("")}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`;
  const name = xml(String(title).replace(/[[\]:*?/\\]/g, " ").slice(0, 31) || "Sheet1");
  return writeZip(new Map([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF1B3"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>`],
    ["xl/worksheets/sheet1.xml", sheet],
  ]));
}

const PAGE = { width: 842, height: 595, margin: 32, size: 7.5 };

function wrapCell(text, width) {
  const max = Math.max(3, Math.floor(width / (PAGE.size * 0.52)));
  const lines = [];
  let line = "";
  for (let word of String(text ?? "").replace(/\s+/g, " ").trim().split(" ")) {
    while (word.length > max) {
      if (line) lines.push(line);
      lines.push(word.slice(0, max));
      line = "";
      word = word.slice(max);
    }
    if (`${line} ${word}`.trim().length > max) {
      lines.push(line);
      line = word;
    } else line = `${line} ${word}`.trim();
  }
  if (line) lines.push(line);
  return lines.length > 5 ? [...lines.slice(0, 4), `${lines[4].slice(0, max - 3)}...`] : lines;
}

/** Landscape A4, the heading row repeated on every page. */
export function tablePdf({ title, note, headers, rows }) {
  const room = PAGE.width - PAGE.margin * 2;
  // A column's share follows its typical text, between a date and a project title.
  const weight = headers.map((head, c) => {
    const lengths = rows.slice(0, 200).map((row) => String(row[c] ?? "").length);
    const mean = lengths.reduce((sum, n) => sum + n, 0) / (lengths.length || 1);
    return Math.min(42, Math.max(6, String(head).length * 0.8, mean));
  });
  const total = weight.reduce((sum, n) => sum + n, 0) || 1;
  const widths = weight.map((n) => (n / total) * room);
  const pages = [];
  let ops = [];
  let y = 0;
  const text = (value, x, at, size, bold) => ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(1)} ${at.toFixed(1)} Td (${pdfText(value)}) Tj ET`);
  const line = (values, bold) => {
    const cells = values.map((value, c) => wrapCell(value, widths[c] - 6));
    const height = Math.max(1, ...cells.map((lines) => lines.length)) * (PAGE.size + 2) + 5;
    if (!bold && y - height < PAGE.margin + 12) start();
    if (bold) ops.push(`1 0.95 0.7 rg ${PAGE.margin} ${(y - height).toFixed(1)} ${room} ${height.toFixed(1)} re f 0 g`);
    let x = PAGE.margin;
    cells.forEach((lines, c) => {
      lines.forEach((part, i) => text(part, x + 3, y - (PAGE.size + 2) * (i + 1), PAGE.size, bold));
      x += widths[c];
    });
    y -= height;
    ops.push(`0.85 G 0.5 w ${PAGE.margin} ${y.toFixed(1)} m ${PAGE.width - PAGE.margin} ${y.toFixed(1)} l S`);
  };
  function start() {
    if (ops.length) pages.push(ops);
    ops = [];
    y = PAGE.height - PAGE.margin;
    if (!pages.length) {
      text(title, PAGE.margin, y - 12, 14, true);
      if (note) text(note, PAGE.margin, y - 26, 8.5, false);
      y -= note ? 38 : 24;
    }
    line(headers, true);
  }
  start();
  rows.forEach((row) => line(row, false));
  pages.push(ops);
  pages.forEach((page, i) => page.push(`BT /F1 7.5 Tf ${PAGE.width - PAGE.margin - 60} 18 Td (Page ${i + 1} of ${pages.length}) Tj ET`));
  return pdfFile(pages.map((page) => page.join("\n")), [PAGE.width, PAGE.height]);
}
