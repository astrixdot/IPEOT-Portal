// Minimal A4 text PDF (Helvetica, WinAnsi). Enough for generated summaries and report stubs.

const ASCII = { "→": "->", "·": "-", "—": "-", "–": "-", "₂": "2", "₃": "3", "“": '"', "”": '"', "‘": "'", "’": "'", "⅞": "7/8", "×": "x", "✓": "v" };

function clean(s) {
  return String(s ?? "")
    .replace(/[→·—–₂₃“”‘’⅞×✓]/g, (c) => ASCII[c])
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrap(text, size, width) {
  const max = Math.floor(width / (size * 0.5));
  const out = [];
  for (const para of String(text ?? "").split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      if ((line + " " + word).trim().length > max) {
        if (line) out.push(line);
        line = word;
      } else {
        line = (line + " " + word).trim();
      }
    }
    out.push(line);
  }
  return out;
}

// blocks: [{ text, size?, bold?, gap? }]
export function makePdf(blocks) {
  const pages = [];
  let ops = [];
  let y = 800;
  const newPage = () => {
    pages.push(ops.join("\n"));
    ops = [];
    y = 800;
  };
  for (const b of blocks) {
    const size = b.size || 11;
    y -= b.gap ?? 4;
    for (const line of wrap(b.text, size, 500)) {
      if (y < 50) newPage();
      ops.push(`BT /${b.bold ? "F2" : "F1"} ${size} Tf 48 ${y} Td (${clean(line)}) Tj ET`);
      y -= size * 1.4;
    }
  }
  pages.push(ops.join("\n"));
  return pdfFile(pages, [595, 842]);
}

export const pdfText = clean;

/** Wraps page contents, drawn with the fonts F1 and F2, in a PDF file. */
export function pdfFile(pages, [width, height]) {
  const objs = [];
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  const kids = [];
  pages.forEach((content, i) => {
    const pageId = 5 + i * 2;
    const contentId = pageId + 1;
    kids.push(`${pageId} 0 R`);
    objs[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
    objs[contentId] = `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`;
  });
  objs[2] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages.length} >>`;

  let body = "%PDF-1.4\n";
  const offsets = [];
  for (let i = 1; i < objs.length; i += 1) {
    offsets[i] = Buffer.byteLength(body);
    body += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objs.length; i += 1) body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}
