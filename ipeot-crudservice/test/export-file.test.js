import test from "node:test";
import assert from "node:assert/strict";
import { tablePdf, tableXlsx } from "../export-file.js";
import { readZip } from "../pptx.js";

const table = { title: "AWP: 2026/27", headers: ["Title", "Days"], rows: [["Gas <lift> & flow", 12], [null, "x"]] };

test("a workbook keeps numbers as numbers and escapes text", () => {
  const files = readZip(tableXlsx(table));
  const sheet = files.get("xl/worksheets/sheet1.xml").toString("utf8");
  assert.match(sheet, /<v>12<\/v>/);
  assert.match(sheet, /Gas &lt;lift&gt; &amp; flow/);
  assert.match(files.get("xl/workbook.xml").toString("utf8"), /name="AWP  2026 27"/);
});

test("a long table runs over several PDF pages", () => {
  const text = tablePdf({ ...table, rows: Array.from({ length: 200 }, (_, i) => [`Row ${i}`, i]) }).toString("latin1");
  assert.ok(text.startsWith("%PDF"));
  assert.ok(Number(/\/Count (\d+)/.exec(text)[1]) > 1);
});
