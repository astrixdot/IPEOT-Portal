import { describe, expect, it } from "vitest";
import { matchRows, parseCsv, parseXlsx } from "./table-file";

const columns = [
  { key: "code", label: "Code", required: true },
  { key: "name", label: "Holiday", required: true },
  { key: "date", label: "Date", required: false },
];

describe("parseCsv", () => {
  it("keeps commas, quotes and line breaks inside a quoted cell", () => {
    expect(parseCsv('﻿Code,Name\r\nA,"One, ""two""\nthree"\r\n')).toEqual([["Code", "Name"], ["A", 'One, "two"\nthree']]);
  });
  it("reads a file saved with semicolons", () => {
    expect(parseCsv("Code;Name\nA;One")).toEqual([["Code", "Name"], ["A", "One"]]);
  });
});

describe("matchRows", () => {
  it("matches headings in any order and case, skips empty lines and keeps the line number", () => {
    const out = matchRows([["holiday", "CODE", "Extra"], ["Republic Day", "R1", "x"], ["", "", ""], ["Holi", "H1", ""]], columns);
    expect(out.rows).toEqual([{ name: "Republic Day", code: "R1" }, { name: "Holi", code: "H1" }]);
    expect(out.lines).toEqual([2, 4]);
    expect(out.missing).toEqual([]);
    expect(out.unknown).toEqual(["Extra"]);
  });
  it("names the required columns that are missing", () => {
    expect(matchRows([["Code"], ["A"]], columns).missing).toEqual(["Holiday"]);
  });
});

/** A stored (uncompressed) zip is enough to exercise the reader. */
function zip(files: Record<string, string>) {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const label = encoder.encode(name);
    const body = encoder.encode(text);
    const local = new Uint8Array(30 + label.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint32(18, body.length, true); lv.setUint32(22, body.length, true); lv.setUint16(26, label.length, true);
    local.set(label, 30);
    const entry = new Uint8Array(46 + label.length);
    const ev = new DataView(entry.buffer);
    ev.setUint32(0, 0x02014b50, true); ev.setUint32(20, body.length, true); ev.setUint32(24, body.length, true); ev.setUint16(28, label.length, true); ev.setUint32(42, offset, true);
    entry.set(label, 46);
    parts.push(local, body); central.push(entry);
    offset += local.length + body.length;
  }
  const end = new Uint8Array(22);
  const view = new DataView(end.buffer);
  view.setUint32(0, 0x06054b50, true); view.setUint16(10, central.length, true); view.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of all) { out.set(part, at); at += part.length; }
  return out.buffer;
}

describe("parseXlsx", () => {
  it("reads shared text, gaps between cells, and a date from its style", async () => {
    const cells = await parseXlsx(zip({
      "xl/workbook.xml": '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      "xl/sharedStrings.xml": "<sst><si><t>Code</t></si><si><r><t>Holi</t></r><r><t>day &amp; more</t></r></si></sst>",
      "xl/styles.xml": '<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
      "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="3"><c r="A3" s="1"><v>46413</v></c><c r="B3"><v>12</v></c></row></sheetData></worksheet>',
    }));
    expect(cells).toEqual([["Code", "", "Holiday & more"], [], ["2027-01-26", "12"]]);
  });
});
