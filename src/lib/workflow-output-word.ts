import { DOMParser, XMLSerializer, type Document, type Element } from "@xmldom/xmldom";
import JSZip from "jszip";
import path from "node:path";
import QRCode from "qrcode";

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
  recordUrl?: string;
};

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const drawing = "http://schemas.openxmlformats.org/drawingml/2006/main";
const picture = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const officeRelationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

async function readXml(zip: JSZip, name: string): Promise<Document> {
  const xml = await zip.file(name)?.async("string");
  if (!xml || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("Cấu trúc biểu mẫu Word không hợp lệ.");
  return new DOMParser({ onError() { throw new Error("Không đọc được XML trong biểu mẫu Word."); } })
    .parseFromString(xml, "application/xml");
}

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

async function fillFooter(zip: JSZip, data: WorkflowOutputWordData) {
  for (const part of zip.file(/^word\/footer\d+\.xml$/)) {
    const xml = await readXml(zip, part.name);
    for (const frame of Array.from(xml.getElementsByTagNameNS(word, "drawing"))) {
      const marker = frame.getElementsByTagNameNS(picture, "cNvPr")[0]?.getAttribute("name");
      if (marker !== "o-qr.png") continue;
      if (!data.recordUrl) {
        frame.parentNode!.removeChild(frame);
        continue;
      }
      const id = frame.getElementsByTagNameNS(drawing, "blip")[0]?.getAttributeNS(officeRelationships, "embed");
      const rels = await readXml(zip, `word/_rels/${path.posix.basename(part.name)}.rels`);
      const rel = Array.from(rels.getElementsByTagName("Relationship")).find(node => node.getAttribute("Id") === id);
      const target = rel?.getAttribute("Target");
      const media = target && path.posix.join("word", target);
      if (!media?.startsWith("word/media/") || !media.endsWith(".png") || !zip.file(media)) {
        throw new Error("Không tìm thấy ảnh QR trong chân trang của mẫu.");
      }
      zip.file(media, await QRCode.toBuffer(data.recordUrl, { width: 264, margin: 4, errorCorrectionLevel: "M" }));
    }
    for (const paragraph of paragraphs(xml)) {
      if (paragraph.textContent === "Tra cứu hồ sơ trên ERP") writeValue(paragraph, `Tra cứu hồ sơ trên ERP · ${data.code}`);
    }
    zip.file(part.name, new XMLSerializer().serializeToString(xml));
  }
}

/** Populate an independent copy of the approved workflow slip, including repeated visits to a step. */
export async function renderWorkflowOutputWord(template: Buffer, data: WorkflowOutputWordData): Promise<Buffer> {
  const zip = await JSZip.loadAsync(template);
  const doc = await readXml(zip, "word/document.xml");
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
  zip.file("word/document.xml", new XMLSerializer().serializeToString(doc));
  await fillFooter(zip, data);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
