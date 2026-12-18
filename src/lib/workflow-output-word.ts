import { DOMParser, XMLSerializer, type Document, type Element } from "@xmldom/xmldom";
import JSZip from "jszip";
import { applyWorkflowFooter, insertWorkflowSignerImages } from "./workflow-output-footer";
import { readWordPart } from "./shared/word-qr";

export type WorkflowOutputWordData = {
  workflowName: string;
  code: string;
  createdAt: string;
  requester: string;
  department: string;
  status: string;
  issuedAt: string;
  title: string;
  content: string;
  result: string;
  steps: { name: string; actor: string; at: string; result: string }[];
  signatures?: { label: string; signer: { employeeId: number; name: string; at: string } | null }[];
  recordUrl: string;
};

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
function paragraphs(container: Document | Element) {
  return Array.from(container.getElementsByTagNameNS(word, "p"));
}

function fieldName(paragraph: Element) {
  const text = Array.from(paragraph.getElementsByTagNameNS(word, "t"), node => node.textContent).join("");
  return /^\{\{([a-z_]+)\}\}$/.exec(text)?.[1];
}

// Each field in this form occupies one paragraph. Word may split its label across runs.
function writeValue(paragraph: Element, value: string) {
  const texts = Array.from(paragraph.getElementsByTagNameNS(word, "t"));
  const first = texts[0];
  const run = first.parentNode!;
  const doc = first.ownerDocument!;
  // Only insert XML 1.0 characters. Keep the template run style and actual Word line breaks.
  const clean = value.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "");
  for (const part of clean.split(/(\r\n|\n|\r|\t)/)) {
    if (!part) continue;
    if (part === "\t" || /^[\r\n]+$/.test(part)) {
      run.insertBefore(doc.createElementNS(word, part === "\t" ? "w:tab" : "w:br"), first);
    } else {
      const text = doc.createElementNS(word, "w:t");
      text.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
      text.textContent = part;
      run.insertBefore(text, first);
    }
  }
  for (const oldText of texts) oldText.parentNode!.removeChild(oldText);
}

function fill(container: Element, values: Record<string, string>) {
  const required = new Set(Object.keys(values));
  for (const paragraph of paragraphs(container)) {
    const key = fieldName(paragraph);
    if (!key) continue;
    if (!Object.hasOwn(values, key)) throw new Error(`Biểu mẫu có trường chưa hỗ trợ: ${key}.`);
    writeValue(paragraph, values[key]);
    required.delete(key);
  }
  if (required.size) throw new Error(`Biểu mẫu thiếu trường ${[...required].join(", ")}.`);
}

async function addSignatures(zip: JSZip, doc: Document, data: WorkflowOutputWordData) {
  const slots = data.signatures;
  if (!slots?.length) return;
  const body = doc.getElementsByTagNameNS(word, "body")[0];
  const section = Array.from(body.childNodes).find(n => n.nodeType === 1 && (n as Element).localName === "sectPr") as Element | undefined;
  const width = Number(section?.getElementsByTagNameNS(word, "pgSz")[0]?.getAttributeNS(word, "w")) || 11906;
  const margins = section?.getElementsByTagNameNS(word, "pgMar")[0];
  const columns = Math.min(2, slots.length);
  const columnWidth = Math.floor((width - Number(margins?.getAttributeNS(word, "left") ?? 1440)
    - Number(margins?.getAttributeNS(word, "right") ?? 1440)) / columns);
  const borders = ["top", "left", "bottom", "right", "insideH", "insideV"]
    .map(side => `<w:${side} w:val="single" w:sz="4" w:color="C9D1DB"/>`).join("");
  // Only Word layout is interpolated here. Names, roles and dates are inserted as text nodes.
  const fragment = (xml: string) => {
    const root = new DOMParser().parseFromString(`<root xmlns:w="${word}">${xml}</root>`, "application/xml").documentElement!;
    return doc.importNode(root.firstChild as Element, true);
  };
  body.insertBefore(fragment('<w:p><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="80"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Xác nhận bằng QR</w:t></w:r></w:p>'), section ?? null);
  const table = fragment(`<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>
    <w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr>
    <w:tblGrid>${`<w:gridCol w:w="${columnWidth}"/>`.repeat(columns)}</w:tblGrid></w:tbl>`);
  body.insertBefore(table, section ?? null);
  const prototype = fragment(`<w:tc><w:tcPr><w:tcW w:w="${columnWidth}" w:type="dxa"/></w:tcPr>
    <w:p><w:pPr><w:spacing w:before="100" w:after="40"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t/></w:r></w:p>
    <w:p><w:pPr><w:spacing w:after="40"/><w:jc w:val="center"/></w:pPr><w:r><w:t/></w:r></w:p>
    <w:p><w:pPr><w:spacing w:after="100"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="19"/></w:rPr><w:t/></w:r></w:p></w:tc>`);
  const images = [];
  for (let i = 0; i < slots.length; i += columns) {
    const row = fragment('<w:tr><w:trPr><w:cantSplit/></w:trPr></w:tr>');
    table.appendChild(row);
    for (const slot of slots.slice(i, i + columns)) {
      const cell = prototype.cloneNode(true) as Element;
      row.appendChild(cell);
      const [label, signer, date] = paragraphs(cell);
      writeValue(label, slot.label);
      writeValue(signer, slot.signer?.name ?? "Chưa ký");
      writeValue(date, slot.signer?.at ?? "");
      if (slot.signer) images.push({ cell, before: signer, employeeId: slot.signer.employeeId });
    }
  }
  await insertWorkflowSignerImages(zip, doc, data.recordUrl, images);
}

/** Populate an independent copy of the approved workflow slip, including repeated visits to a step. */
export async function renderWorkflowOutputWord(template: Buffer, data: WorkflowOutputWordData): Promise<Buffer> {
  const zip = await JSZip.loadAsync(template);
  const doc = await readWordPart(zip, "word/document.xml");
  const rows = Array.from(doc.getElementsByTagNameNS(word, "tr"));
  const prototypes = rows.filter(row => paragraphs(row).some(paragraph => fieldName(paragraph) === "buoc_xu_ly"));
  if (prototypes.length !== 1) throw new Error("Biểu mẫu cần một dòng mẫu cho bảng Quá trình xử lý.");
  const row = prototypes[0];
  const table = row.parentNode!;
  const header = rows.find(candidate => candidate.parentNode === table);
  if (header && header !== row && !header.getElementsByTagNameNS(word, "tblHeader").length) {
    const properties = header.getElementsByTagNameNS(word, "trPr")[0] ?? doc.createElementNS(word, "w:trPr");
    if (!properties.parentNode) header.insertBefore(properties, header.firstChild);
    properties.appendChild(doc.createElementNS(word, "w:tblHeader"));
  }
  const after = row.nextSibling;
  table.removeChild(row);
  fill(doc.documentElement!, {
    ten_quy_trinh: data.workflowName, ma_ho_so: data.code, ngay_lap: data.createdAt,
    nguoi_lap: data.requester, phong_ban: data.department, trang_thai: data.status,
    ngay_xuat: data.issuedAt, tieu_de: data.title, noi_dung: data.content, ket_qua_ho_so: data.result,
  });
  for (const step of data.steps) {
    const copy = row.cloneNode(true) as Element;
    fill(copy, { buoc_xu_ly: step.name, nguoi_xu_ly: step.actor, thoi_diem: step.at, ket_qua_buoc: step.result });
    table.insertBefore(copy, after);
  }
  await addSignatures(zip, doc, data);
  await applyWorkflowFooter(zip, doc, data.recordUrl, data.code);
  zip.file("word/document.xml", new XMLSerializer().serializeToString(doc));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
