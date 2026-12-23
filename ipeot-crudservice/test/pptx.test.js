import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildPptx, parsePptx, readZip, writeZip } from "../pptx.js";

const template = fs.readFileSync(new URL("../assets/AWP_Template_2027-28.pptx", import.meta.url));
const SLIDE = "ppt/slides/slide2.xml";
const project = (n) => ({ title: `Title ${n}`, backgroundReasons: `Background ${n}`, scopeOfWork: `Scope ${n}`, envisagedBenefit: `Benefit ${n}`, coordinator: `Name ${n}` });
const read = (buf) => parsePptx(buf).filter((s) => "title" in s.fields);

function deck(...projects) {
  return buildPptx(template, { cover: {}, projects });
}

function editSlide(buf, fn) {
  const files = readZip(buf);
  files.set(SLIDE, Buffer.from(fn(files.get(SLIDE).toString("utf8")), "utf8"));
  return writeZip(files);
}

const shapesOf = (buf, path) => [...readZip(buf).get(path).toString("utf8").matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].map((m) => m[0]);
const withShapes = (buf, shapes) => editSlide(buf, (xml) => xml.replace(/<p:sp>[\s\S]*<\/p:sp>/, () => shapes.join("")));

test("one slide per project gives one entry per project", () => {
  const out = read(deck(project(1), project(2), project(3)));
  assert.deepEqual(out.map((s) => s.fields), [project(1), project(2), project(3)]);
  assert.deepEqual(out.map((s) => [s.slideNo, s.part, s.parts]), [[2, 1, 1], [3, 1, 1], [4, 1, 1]]);
});

test("a second set of boxes on the same slide is a second project", () => {
  const two = deck(project(1), project(2));
  const a = shapesOf(two, SLIDE);
  const b = shapesOf(two, "ppt/slides/slide3.xml");
  const first = (buf) => read(buf).filter((s) => s.slideNo === 2);
  assert.deepEqual(first(withShapes(two, [...a, ...b])).map((s) => s.fields), [project(1), project(2)]);
  assert.deepEqual(first(withShapes(two, a.flatMap((x, i) => [x, b[i]]))).map((s) => s.fields), [project(1), project(2)]);
});

test("a box missing from the first project does not shift the second project's text", () => {
  const two = deck(project(1), project(2));
  const a = shapesOf(two, SLIDE).filter((x) => !x.includes("Benefit 1"));
  const out = read(withShapes(two, [...a, ...shapesOf(two, "ppt/slides/slide3.xml")])).filter((s) => s.slideNo === 2);
  assert.equal(out[0].fields.envisagedBenefit, undefined);
  assert.equal(out[1].fields.envisagedBenefit, "Benefit 2");
});

const lines = (xml, from, texts, pPr = "") =>
  xml.replace(new RegExp(`<a:p>(?:(?!</a:p>)[\\s\\S])*<a:t>${from}</a:t>[\\s\\S]*?</a:p>`), () => texts.map((t) => `<a:p>${pPr}<a:r><a:t>${t}</a:t></a:r></a:p>`).join(""));

test("numbered titles in one box are separate projects; unnumbered fields are shared", () => {
  const buf = editSlide(deck(project(1)), (xml) => lines(lines(xml, "Title 1", ["1. Alpha", "2. Beta"]), "Scope 1", ["1) Scope A", "more A", "2) Scope B"]));
  const out = read(buf).map((s) => s.fields);
  assert.deepEqual(out.map((f) => f.title), ["Alpha", "Beta"]);
  assert.deepEqual(out.map((f) => f.scopeOfWork), ["Scope A\nmore A", "Scope B"]);
  assert.deepEqual(out.map((f) => f.coordinator), ["Name 1", "Name 1"]);
});

test("PowerPoint automatic numbering in the title box also splits", () => {
  const buf = editSlide(deck(project(1)), (xml) => lines(xml, "Title 1", ["Alpha", "Beta"], '<a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr>'));
  assert.deepEqual(read(buf).map((s) => s.fields.title), ["Alpha", "Beta"]);
});

test("a wrapped title and a numbered scope stay one project", () => {
  const buf = editSlide(deck(project(1)), (xml) => lines(lines(xml, "Title 1", ["Corrosion study of", "36 inch trunk line"]), "Scope 1", ["1. Survey", "2. Report"]));
  const out = read(buf);
  assert.equal(out.length, 1);
  assert.equal(out[0].fields.title, "Corrosion study of\n36 inch trunk line");
  assert.equal(out[0].fields.scopeOfWork, "1. Survey\n2. Report");
});

test("text typed inside the brackets is kept; untouched hints are blank", () => {
  assert.equal(read(deck({ ...project(1), title: "[My project]" }))[0].fields.title, "My project");
  assert.ok(Object.values(read(template)[0].fields).every((v) => v === ""));
});
