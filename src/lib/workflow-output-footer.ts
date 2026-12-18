import { createHash } from "node:crypto";
import path from "node:path";
import { XMLSerializer, type Document, type Element } from "@xmldom/xmldom";
import JSZip from "jszip";
import QRCode from "qrcode";
import { employeeProfilePath } from "./employee-link";
import { WORKFLOW_QR_FOOTER_MM, WORKFLOW_QR_MARGIN_MM, WORKFLOW_QR_SIZE_MM } from "./workflow-qr-layout";
import { attachRelationship, parseWordXml, qrParagraph, readWordPart, wordNamespaces } from "./shared/word-qr";

const { word, rel, packageRel, picture, drawing, graphics } = wordNamespaces;
const contentTypes = "http://schemas.openxmlformats.org/package/2006/content-types";
const marker = "workflow-record-qr";
const marginTwips = Math.round(WORKFLOW_QR_MARGIN_MM * 1440 / 25.4);
const footerTwips = Math.round(WORKFLOW_QR_FOOTER_MM * 1440 / 25.4);
const serializer = new XMLSerializer();

function mediaName(recordUrl: string) {
  return "workflow-qr-right-v1-" + createHash("sha256").update(recordUrl).digest("hex") + ".png";
}

const signerMedia = /^word\/media\/workflow-signer-([1-9]\d*)\.png$/;

async function writeSignerImage(zip: JSZip, employeeId: number, recordUrl: string) {
  const target = `media/workflow-signer-${employeeId}.png`;
  const url = new URL(employeeProfilePath(employeeId), recordUrl).href;
  zip.file("word/" + target, await QRCode.toBuffer(url, { width: 264, margin: 4, errorCorrectionLevel: "M" }));
  return target;
}

export async function insertWorkflowSignerImages(zip: JSZip, doc: Document, recordUrl: string, images: { cell: Element; before: Element; employeeId: number }[]) {
  if (!images.length) return;
  const part = "word/_rels/document.xml.rels";
  const links = await readWordPart(zip, part);
  const ids = new Map<number, string>();
  let shapeId = Math.max(0, ...Array.from(doc.getElementsByTagNameNS(drawing, "docPr"), el => Number(el.getAttribute("id")) || 0));
  for (const { cell, before, employeeId } of images) {
    let id = ids.get(employeeId);
    if (!id) {
      id = attachRelationship(links, "image", await writeSignerImage(zip, employeeId, recordUrl));
      ids.set(employeeId, id);
    }
    cell.insertBefore(doc.importNode(qrParagraph(id, ++shapeId, {
      sizeMm: WORKFLOW_QR_SIZE_MM, name: "workflow-signer-qr", description: "QR nhân sự đã ký",
    }), true), before);
  }
  zip.file(part, serializer.serializeToString(links));
}

export async function hasCurrentWorkflowFooter(docx: Buffer, recordUrl: string) {
  const zip = await JSZip.loadAsync(docx);
  return Boolean(zip.file("word/media/" + mediaName(recordUrl)));
}

// Bản đã phát hành có thể vẫn dùng ô QR bên trái hoặc chưa có chân trang.
export async function updateArchivedWorkflowFooter(source: Buffer, recordUrl: string) {
  const zip = await JSZip.loadAsync(source);
  const doc = await readWordPart(zip, "word/document.xml");
  for (const entry of zip.file(signerMedia)) {
    await writeSignerImage(zip, Number(signerMedia.exec(entry.name)![1]), recordUrl);
  }
  await applyWorkflowFooter(zip, doc, recordUrl);
  zip.file("word/document.xml", serializer.serializeToString(doc));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

export async function applyWorkflowFooter(zip: JSZip, doc: Document, recordUrl: string, code?: string) {
  const relationshipsName = "word/_rels/document.xml.rels";
  const relationships = await readWordPart(zip, relationshipsName);
  const types = await readWordPart(zip, "[Content_Types].xml");
  const sections = Array.from(doc.getElementsByTagNameNS(word, "sectPr"));
  if (!sections.length) throw Error("Biểu mẫu Word thiếu cấu hình trang.");
  const targetById = new Map(Array.from(relationships.getElementsByTagNameNS(packageRel, "Relationship"))
    .filter(node => node.getAttribute("Type") === rel + "/footer" && node.getAttribute("TargetMode") !== "External")
    .map(node => [node.getAttribute("Id"), path.posix.resolve("/word", node.getAttribute("Target") || "").slice(1)]));
  const inherited = new Map<string, string>();
  const rightMargins = new Map<string, number>();
  let newPart: string | undefined;
  let newId: string | undefined;
  for (const [index, section] of sections.entries()) {
    const references = Array.from(section.getElementsByTagNameNS(word, "footerReference"));
    for (const reference of references) {
      const target = targetById.get(reference.getAttributeNS(rel, "id"));
      if (!target || !target.startsWith("word/") || !zip.file(target)) throw Error("Liên kết chân trang Word không hợp lệ.");
      inherited.set(reference.getAttributeNS(word, "type")!, target);
    }
    // Word kế thừa từng loại chân trang từ section trước. Ở section đầu, loại thiếu để trắng.
    if (index === 0) {
      const present = new Set(references.map(r => r.getAttributeNS(word, "type")));
      for (const type of ["default", "first", "even"]) {
        if (present.has(type)) continue;
        if (!newPart) {
          let n = 1;
          while (zip.file(`word/footer${n}.xml`)) n++;
          newPart = `word/footer${n}.xml`;
          newId = attachRelationship(relationships, "footer", path.posix.basename(newPart));
          const override = types.createElementNS(contentTypes, "Override");
          override.setAttribute("PartName", "/" + newPart);
          override.setAttribute("ContentType", "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml");
          types.documentElement!.appendChild(override);
        }
        inherited.set(type, newPart);
        const reference = doc.createElementNS(word, "w:footerReference");
        reference.setAttributeNS(word, "w:type", type);
        reference.setAttributeNS(rel, "r:id", newId!);
        const afterReferences = Array.from(section.childNodes).find(n => n.nodeType === 1
          && !["headerReference", "footerReference"].includes((n as Element).localName!));
        section.insertBefore(reference, afterReferences ?? null);
      }
    }
    let margin = section.getElementsByTagNameNS(word, "pgMar")[0];
    if (!margin) {
      margin = doc.createElementNS(word, "w:pgMar");
      for (const name of ["top", "bottom", "left", "right"]) margin.setAttributeNS(word, "w:" + name, "1440");
      for (const [name, value] of [["header", "720"], ["gutter", "0"]]) margin.setAttributeNS(word, "w:" + name, value);
      const size = section.getElementsByTagNameNS(word, "pgSz")[0];
      const later = Array.from(section.childNodes).find(n => n.nodeType === 1
        && !["headerReference", "footerReference", "footnotePr", "endnotePr", "type"].includes((n as Element).localName!));
      section.insertBefore(margin, size ? size.nextSibling : later ?? null);
    }
    // Khi nhiều section dùng chung chân trang, chọn lề nhỏ nhất để QR luôn nằm trong trang.
    const right = Number(margin.getAttributeNS(word, "right") ?? "1440");
    for (const part of inherited.values()) {
      rightMargins.set(part, Math.min(rightMargins.get(part) ?? Infinity, right));
    }
    margin.setAttributeNS(word, "w:footer", String(marginTwips));
    margin.setAttributeNS(word, "w:bottom", String(Math.max(Number(margin.getAttributeNS(word, "bottom")) || 0, footerTwips)));
  }
  // Dọn những ảnh do chính bộ xuất cũ sinh khi đổi địa chỉ của bản in.
  for (const previous of zip.file(/^word\/media\/workflow-qr-right-v1-[a-f0-9]{64}\.png$/)) zip.remove(previous.name);
  const file = mediaName(recordUrl);
  zip.file("word/media/" + file, await QRCode.toBuffer(recordUrl, { width: 264, margin: 4, errorCorrectionLevel: "M" }));
  if (!Array.from(types.getElementsByTagNameNS(contentTypes, "Default")).some(node => node.getAttribute("Extension")?.toLowerCase() === "png")) {
    const png = types.createElementNS(contentTypes, "Default");
    png.setAttribute("Extension", "png");
    png.setAttribute("ContentType", "image/png");
    types.documentElement!.appendChild(png);
  }
  let shapeId = Math.max(0, ...Array.from(doc.getElementsByTagNameNS(drawing, "docPr"), el => Number(el.getAttribute("id")) || 0));
  for (const [part, rightMargin] of rightMargins) {
    const footer = part === newPart ? parseWordXml(`<w:ftr xmlns:w="${word}"/>`) : await readWordPart(zip, part);
    const footerRelationships = path.posix.join(path.posix.dirname(part), "_rels", path.posix.basename(part) + ".rels");
    const links = zip.file(footerRelationships) ? await readWordPart(zip, footerRelationships) : parseWordXml(`<Relationships xmlns="${packageRel}"/>`);
    for (const old of Array.from(footer.getElementsByTagNameNS(word, "drawing"))) {
      const name = old.getElementsByTagNameNS(picture, "cNvPr")[0]?.getAttribute("name");
      if (name === marker) {
        const embed = old.getElementsByTagNameNS(graphics, "blip")[0]?.getAttributeNS(rel, "embed");
        const previous = Array.from(links.getElementsByTagNameNS(packageRel, "Relationship")).find(r => r.getAttribute("Id") === embed);
        if (previous) previous.parentNode!.removeChild(previous);
        const paragraph = old.parentNode!.parentNode!;
        paragraph.parentNode!.removeChild(paragraph);
      } else if (name === "o-qr.png") {
        old.parentNode!.removeChild(old);
      }
    }
    for (const node of Array.from(footer.getElementsByTagNameNS(word, "t"))) {
      if (code && node.textContent === "Tra cứu hồ sơ trên ERP") node.textContent += " · " + code;
    }
    shapeId = Math.max(shapeId, ...Array.from(footer.getElementsByTagNameNS(drawing, "docPr"), el => Number(el.getAttribute("id")) || 0)) + 1;
    const qr = attachRelationship(links, "image", path.posix.relative(path.posix.dirname(part), "word/media/" + file));
    footer.documentElement!.appendChild(footer.importNode(qrParagraph(qr, shapeId, {
      sizeMm: WORKFLOW_QR_SIZE_MM, name: marker, description: "QR hồ sơ quy trình",
      rightIndent: marginTwips - rightMargin,
    }), true));
    zip.file(part, serializer.serializeToString(footer));
    zip.file(footerRelationships, serializer.serializeToString(links));
  }
  zip.file(relationshipsName, serializer.serializeToString(relationships));
  zip.file("[Content_Types].xml", serializer.serializeToString(types));
}
