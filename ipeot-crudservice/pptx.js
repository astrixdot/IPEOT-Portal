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
    paras.push({ text, auto: /<a:buAutoNum\b/.test(inner) });
  }
  return paras;
}

const TEMPLATE_HINTS = new Set([
  "Name of the work centre",
  "Asset / Plant / Services",
  "Name · CPF no.",
  "Number",
  "Project title",
  "Background, reasons and challenges",
  "Scope of work and expected deliverables",
  "Envisaged benefit",
  "Name · Designation · CPF no. · Mobile no.",
  "Urgency",
]);

// An untouched "[hint]" is blank; text typed inside the brackets is an answer.
function cleanValue(value) {
  const text = value.trim();
  const inner = text.match(/^\[([^[\]]*)\]$/)?.[1].trim();
  if (inner === undefined) return text;
  return TEMPLATE_HINTS.has(inner) ? "" : inner;
}

// Splits "1. … 2. …" (typed, or PowerPoint's automatic numbering) into its items; null when it is not such a list.
function numberedItems(paras) {
  const items = [];
  for (const { text, auto } of paras) {
    const typed = text.match(/^\s*\(?(\d{1,2})[.)]\s*(?=\D)(.+)$/);
    const next = items.length + 1;
    if (typed && Number(typed[1]) === next) items.push([typed[2]]);
    else if (auto) items.push([text]);
    else if (items.length === 0) return null;
    else items[items.length - 1].push(text);
  }
  return items.length > 1 ? items.map((lines) => cleanValue(lines.join("\n"))) : null;
}

// Groups the labelled boxes of one slide into projects, so a second set of boxes does not overwrite the first.
function groupBoxes(boxes) {
  const titles = boxes.filter((b) => b.key === "title").length;
  if (titles < 2) {
    const group = {};
    for (const b of boxes) if (!group[b.key]?.length) group[b.key] = b.paras;
    return [group];
  }
  // Boxes pasted project by project: each title starts the next project.
  const inOrder = [];
  let clean = boxes[0].key === "title";
  for (const b of boxes) {
    if (b.key === "title") inOrder.push({});
    const group = inOrder[inOrder.length - 1];
    if (!group || b.key in group) {
      clean = false;
      break;
    }
    group[b.key] = b.paras;
  }
  if (clean) return inOrder;
  // Boxes copied field by field: the nth box of a label belongs to the nth project.
  const byCount = Array.from({ length: titles }, () => ({}));
  const seen = {};
  for (const b of boxes) {
    const n = seen[b.key] ?? 0;
    seen[b.key] = n + 1;
    const group = byCount[Math.min(n, titles - 1)];
    group[b.key] = [...(group[b.key] || []), ...b.paras];
  }
  return byCount;
}

// One group of boxes is one project, unless its title box holds a numbered list of titles.
function projectsFromGroup(group) {
  const whole = Object.fromEntries(Object.entries(group).map(([key, paras]) => [key, cleanValue(paras.map((p) => p.text).join("\n"))]));
  const titles = group.title && numberedItems(group.title);
  if (!titles) return [whole];
  // A field without a matching list is shared: every project keeps its full text.
  const lists = Object.fromEntries(Object.entries(group).map(([key, paras]) => [key, numberedItems(paras)]));
  return titles.map((_, i) =>
    Object.fromEntries(Object.keys(group).map((key) => [key, lists[key]?.length === titles.length ? lists[key][i] : whole[key]])),
  );
}

function slideOrder(files) {
  const pres = files.get("ppt/presentation.xml")?.toString("utf8") || "";
  const rels = files.get("ppt/_rels/presentation.xml.rels")?.toString("utf8") || "";
  const target = new Map([...rels.matchAll(/<Relationship [^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)].map((m) => [m[1], m[2]]));
  const ids = [...pres.matchAll(/<p:sldId [^>]*r:id="([^"]+)"/g)].map((m) => m[1]);
  return ids.map((id) => `ppt/${target.get(id)}`).filter((path) => files.has(path));
}

// Returns one entry per project; a slide that carries several projects yields several entries with the same slideNo.
export function parsePptx(buf) {
  const files = readZip(buf);
  const slides = [];
  slideOrder(files).forEach((path, index) => {
    const xml = files.get(path).toString("utf8");
    const boxes = [];
    for (const shape of xml.matchAll(/<p:sp(?:\s[^>]*)?>[\s\S]*?<\/p:sp>/g)) {
      const paras = shapeParagraphs(shape[0]).filter((p) => p.text.trim() !== "");
      if (paras.length === 0) continue;
      let label = paras[0].text.trim();
      let rest = paras.slice(1);
      const inline = label.match(/^([^:]{3,80}):\s*(.+)$/);
      if (inline && rest.length === 0) {
        label = inline[1];
        rest = [{ text: inline[2], auto: false }];
      }
      const hit = FIELD_LABELS.find(([, re]) => re.test(label.replace(/:$/, "")));
      if (!hit) continue;
      boxes.push({ key: hit[0], paras: rest });
    }
    const projects = groupBoxes(boxes).flatMap(projectsFromGroup);
    projects.forEach((fields, i) => slides.push({ slideNo: index + 1, part: i + 1, parts: projects.length, fields }));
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
