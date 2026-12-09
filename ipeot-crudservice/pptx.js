import zlib from "node:zlib";

export function readZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw Object.assign(new Error("Not a valid PPTX file"), { status: 400, code: "bad_pptx" });
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count; n += 1) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    const lNameLen = buf.readUInt16LE(local + 26);
    const lExtraLen = buf.readUInt16LE(local + 28);
    const start = local + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(start, start + compSize);
    files.set(name, method === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

export function writeZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, data] of files) {
    const nameBuf = Buffer.from(name, "utf8");
    const body = Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8");
    const comp = zlib.deflateRawSync(body);
    const crc = zlib.crc32(body) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(body.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, comp);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(body.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.size, 8);
  end.writeUInt16LE(files.size, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}

function unescapeXml(s) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function escapeXml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const FIELD_LABELS = [
  ["title", /^project title/i],
  ["backgroundReasons", /^background/i],
  ["scopeOfWork", /^scope of work/i],
  ["envisagedBenefit", /^envisaged benefit/i],
  ["coordinator", /^project coordinator/i],
  ["urgencyJustification", /^why it cannot wait/i],
  ["proposedBy", /^proposed by/i],
  ["workCentreType", /^work centre type/i],
  ["coordinatorName", /^coordinator$/i],
  ["totalProjects", /^total no\. of projects/i],
];

export const PROJECT_FIELDS = ["title", "backgroundReasons", "scopeOfWork", "envisagedBenefit", "coordinator"];

function shapeParagraphs(shapeXml) {
  const paras = [];
  for (const m of shapeXml.matchAll(/<a:p>([\s\S]*?)<\/a:p>|<a:p\s[^>]*>([\s\S]*?)<\/a:p>/g)) {
    const inner = m[1] ?? m[2] ?? "";
    const text = [...inner.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((t) => unescapeXml(t[1])).join("");
    paras.push(text);
  }
  return paras;
}

function isHint(value) {
  return /^\[.*\]$/.test(value.trim());
}

function slideOrder(files) {
  const pres = files.get("ppt/presentation.xml")?.toString("utf8") || "";
  const rels = files.get("ppt/_rels/presentation.xml.rels")?.toString("utf8") || "";
  const target = new Map([...rels.matchAll(/<Relationship [^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)].map((m) => [m[1], m[2]]));
  const ids = [...pres.matchAll(/<p:sldId [^>]*r:id="([^"]+)"/g)].map((m) => m[1]);
  return ids.map((id) => `ppt/${target.get(id)}`).filter((path) => files.has(path));
}

export function parsePptx(buf) {
  const files = readZip(buf);
  const slides = [];
  slideOrder(files).forEach((path, index) => {
    const xml = files.get(path).toString("utf8");
    const fields = {};
    for (const shape of xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)) {
      const paras = shapeParagraphs(shape[0]).filter((p) => p.trim() !== "");
      if (paras.length === 0) continue;
      let label = paras[0].trim();
      let rest = paras.slice(1);
      const inline = label.match(/^([^:]{3,80}):\s*(.+)$/);
      if (inline && rest.length === 0) {
        label = inline[1];
        rest = [inline[2]];
      }
      const hit = FIELD_LABELS.find(([, re]) => re.test(label.replace(/:$/, "")));
      if (!hit) continue;
      const value = rest.join("\n").trim();
      fields[hit[0]] = value && !isHint(value) ? value : "";
    }
    slides.push({ slideNo: index + 1, fields });
  });
  return slides;
}

function fillSlide(xml, values) {
  return xml.replace(/<a:t>\[([^\]<]*)\]<\/a:t>/g, (whole, hint) => {
    const key = hint.trim();
    if (!(key in values)) return whole;
    return `<a:t>${escapeXml(values[key])}</a:t>`;
  });
}

function replaceTitle(xml, from, to) {
  return xml.replace(`<a:t>${from}</a:t>`, `<a:t>${escapeXml(to)}</a:t>`);
}

// Builds a deck from the template: the cover (when present) then one copy of the project slide per project.
export function buildPptx(templateBuf, { cover, projects, single }) {
  const files = readZip(templateBuf);
  const order = slideOrder(files);
  const projectPath = order[order.length - 1];
  const coverPath = single ? null : order[0];
  const projectXml = files.get(projectPath).toString("utf8");
  const projectRels = files.get(projectPath.replace("slides/", "slides/_rels/") + ".rels");

  for (const path of order) {
    files.delete(path);
    files.delete(path.replace("slides/", "slides/_rels/") + ".rels");
  }

  const out = [];
  if (coverPath) {
    out.push({
      xml: fillSlide(templateCoverXml(templateBuf, coverPath), {
        "Name of the work centre": cover.proposedBy || "",
        "Asset / Plant / Services": cover.workCentreType || "",
        "Name · CPF no.": cover.coordinator || "",
        Number: String(cover.totalProjects ?? projects.length),
      }),
    });
  }
  projects.forEach((p, i) => {
    let xml = fillSlide(projectXml, {
      "Project title": p.title || "",
      "Background, reasons and challenges": p.backgroundReasons || "",
      "Scope of work and expected deliverables": p.scopeOfWork || "",
      "Envisaged benefit": p.envisagedBenefit || "",
      "Name · Designation · CPF no. · Mobile no.": p.coordinator || "",
      Urgency: p.urgencyJustification || "",
    });
    if (!single) xml = replaceTitle(xml, "Project No. 1", `Project No. ${i + 1}${p.proposalNo ? ` · ${p.proposalNo}` : ""}`);
    out.push({ xml });
  });

  let pres = files.get("ppt/presentation.xml").toString("utf8");
  let rels = files.get("ppt/_rels/presentation.xml.rels").toString("utf8");
  let types = files.get("[Content_Types].xml").toString("utf8");
  rels = rels.replace(/<Relationship [^>]*relationships\/slide"[^>]*\/>/g, "");
  types = types.replace(/<Override PartName="\/ppt\/slides\/slide\d+\.xml"[^>]*\/>/g, "");
  const sldIds = [];
  const relXml = [];
  const typeXml = [];
  out.forEach((slide, i) => {
    const n = i + 1;
    files.set(`ppt/slides/slide${n}.xml`, Buffer.from(slide.xml, "utf8"));
    files.set(`ppt/slides/_rels/slide${n}.xml.rels`, projectRels);
    sldIds.push(`<p:sldId id="${256 + i}" r:id="rIdS${n}"/>`);
    relXml.push(
      `<Relationship Id="rIdS${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${n}.xml"/>`,
    );
    typeXml.push(
      `<Override PartName="/ppt/slides/slide${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    );
  });
  pres = pres.replace(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/, `<p:sldIdLst>${sldIds.join("")}</p:sldIdLst>`);
  rels = rels.replace("</Relationships>", `${relXml.join("")}</Relationships>`);
  types = types.replace("</Types>", `${typeXml.join("")}</Types>`);
  files.set("ppt/presentation.xml", Buffer.from(pres, "utf8"));
  files.set("ppt/_rels/presentation.xml.rels", Buffer.from(rels, "utf8"));
  files.set("[Content_Types].xml", Buffer.from(types, "utf8"));
  return writeZip(files);
}

function templateCoverXml(templateBuf, coverPath) {
  return readZip(templateBuf).get(coverPath).toString("utf8");
}
