import { createHash } from "node:crypto";
import path from "node:path";
import { DOMParser, XMLSerializer, type Document } from "@xmldom/xmldom";
import JSZip from "jszip";
import QRCode from "qrcode";

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRel = "http://schemas.openxmlformats.org/package/2006/relationships";
const picture = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const drawing = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const graphics = "http://schemas.openxmlformats.org/drawingml/2006/main";

export const wordNamespaces = { word, rel, packageRel, picture, drawing, graphics };
const serializer = new XMLSerializer();

export function parseWordXml(xml: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error("Cấu trúc biểu mẫu Word không hợp lệ.");
  return new DOMParser({ onError() { throw Error("Không đọc được XML trong biểu mẫu Word."); } })
    .parseFromString(xml, "application/xml");
}

export async function readWordPart(zip: JSZip, name: string): Promise<Document> {
  const xml = await zip.file(name)?.async("string");
  if (!xml) throw Error("Thiếu thành phần trong biểu mẫu Word.");
  return parseWordXml(xml);
}

export function attachRelationship(doc: Document, type: string, target: string) {
  const used = new Set(Array.from(doc.getElementsByTagNameNS(packageRel, "Relationship"), r => r.getAttribute("Id")));
  let next = used.size + 1;
  while (used.has("rId" + next)) next++;
  const id = "rId" + next;
  const node = doc.createElementNS(packageRel, "Relationship");
  node.setAttribute("Id", id);
  node.setAttribute("Type", rel + "/" + type);
  node.setAttribute("Target", target);
  doc.documentElement!.appendChild(node);
  return id;
}

export function qrParagraph(relationshipId: string, shapeId: number, options: {
  sizeMm: number; name: string; description: string; rightIndent?: number;
}) {
  const { name, description, sizeMm, rightIndent } = options;
  const emu = sizeMm * 36000;
  const alignment = rightIndent === undefined ? '<w:jc w:val="center"/>'
    : `<w:ind w:right="${rightIndent}"/><w:jc w:val="right"/>`;
  const paragraph = parseWordXml(`<w:p xmlns:w="${word}" xmlns:r="${rel}" xmlns:wp="${drawing}"
    xmlns:a="${graphics}" xmlns:pic="${picture}">
    <w:pPr><w:spacing w:before="0" w:after="0"/>${alignment}</w:pPr>
    <w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">
      <wp:extent cx="${emu}" cy="${emu}"/><wp:docPr id="${shapeId}"/>
      <a:graphic><a:graphicData uri="${picture}"><pic:pic>
        <pic:nvPicPr><pic:cNvPr id="0"/><pic:cNvPicPr/></pic:nvPicPr>
        <pic:blipFill><a:blip r:embed="${relationshipId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
        <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu}" cy="${emu}"/></a:xfrm>
        <a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
      </pic:pic></a:graphicData></a:graphic>
    </wp:inline></w:drawing></w:r></w:p>`).documentElement!;
  // Dùng DOM để tên và mô tả có dấu nháy hoặc ký tự đặc biệt vẫn tạo XML hợp lệ.
  const props = paragraph.getElementsByTagNameNS(drawing, "docPr")[0];
  props.setAttribute("name", name);
  props.setAttribute("descr", description);
  paragraph.getElementsByTagNameNS(picture, "cNvPr")[0].setAttribute("name", name);
  return paragraph;
}

// Chỉ thay nội dung ô có sẵn, giữ cách căn dòng của biểu mẫu.
export async function templateQrDrawing(zip: JSZip, part: string, url: string, label: string, shapeId: number, sizeMm: number) {
  const name = "media/qr-" + createHash("sha256").update(url).digest("hex") + ".png";
  if (!zip.file("word/" + name)) zip.file("word/" + name, await QRCode.toBuffer(url, { width: 300, margin: 4, errorCorrectionLevel: "M" }));
  const linksPart = "word/_rels/" + path.posix.basename(part) + ".rels";
  const links = zip.file(linksPart) ? await readWordPart(zip, linksPart) : parseWordXml(`<Relationships xmlns="${packageRel}"/>`);
  const id = attachRelationship(links, "image", name);
  zip.file(linksPart, serializer.serializeToString(links));
  return qrParagraph(id, shapeId, { sizeMm, name: label, description: label })
    .getElementsByTagNameNS(word, "drawing")[0];
}
