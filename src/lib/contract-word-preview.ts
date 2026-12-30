import { XMLSerializer, type Document, type Element } from "@xmldom/xmldom";
import JSZip from "jszip";
import { validateOfficeZip } from "./shared/office-zip";
import { readWordPart, wordNamespaces } from "./shared/word-qr";

const { word, rel, packageRel } = wordNamespaces;
const main = "word/document.xml";
const relationships = "word/_rels/document.xml.rels";

// Word có thể tách mã liên kết email thành nhiều đoạn khi theo dõi thay đổi.
// Chỉ giữ kết quả tĩnh của trường mailto trùng địa chỉ hiển thị trong cùng đoạn.
// Không tính lại trường hay chấp nhận/từ chối các sửa đổi trong tài liệu.
function flattenEmailFields(doc: Document) {
  const { word } = wordNamespaces;
  if (!doc.getElementsByTagNameNS(word, "fldChar").length) return false;
  const remove = new Set<Element>();
  for (const paragraph of Array.from(doc.getElementsByTagNameNS(word, "p"))) {
    let field: { code: string; label?: string } | undefined;
    for (const node of Array.from(paragraph.getElementsByTagNameNS(word, "*"))) {
      if (node.localName === "fldChar") {
        const type = node.getAttributeNS(word, "fldCharType");
        if (type === "begin" && !field) field = { code: "" };
        else if (type === "separate" && field && field.label === undefined) field.label = "";
        else if (type === "end" && field?.label) {
          const address = /^HYPERLINK\s+"mailto:([a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,})"$/i.exec(field.code.trim())?.[1];
          if (!address || address.toLowerCase() !== field.label.trim().toLowerCase()) return false;
          field = undefined;
        } else return false;
        remove.add(node);
      } else if (field && node.localName === "instrText" && field.label === undefined) {
        field.code += node.textContent;
        remove.add(node);
      } else if (field && node.localName === "t" && field.label !== undefined) {
        field.label += node.textContent;
      } else if (field && /^(p|t|instrText|delText|delInstrText|fldSimple|br|tab|drawing|object)$/.test(node.localName ?? "")) {
        return false;
      }
    }
    if (field) return false;
  }
  for (const node of remove) node.parentNode!.removeChild(node);
  return remove.size > 0;
}

// Word tự tạo liên kết khi nhập email. Chỉ gỡ liên kết trùng khớp với
// địa chỉ nhìn thấy, trên bản sao trong bộ nhớ. Tệp lưu và tải giữ nguyên.
// Bản sao vẫn phải qua validateEditableOffice trước khi dùng hoặc xuất PDF.
export async function contractWordPreview(bytes: Buffer, inspect?: (doc: Document, zip: JSZip) => Promise<void>) {
  await validateOfficeZip(bytes, "docx");
  const zip = await JSZip.loadAsync(bytes);
  const links = zip.file(relationships) ? await readWordPart(zip, relationships) : undefined;
  const emails = links ? Array.from(links.getElementsByTagNameNS(packageRel, "Relationship")).filter(link =>
    link.getAttribute("TargetMode") === "External" && link.getAttribute("Type") === rel + "/hyperlink" &&
    /^mailto:[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(link.getAttribute("Target") ?? "")) : [];
  const doc = await readWordPart(zip, main);
  await inspect?.(doc, zip);
  const fields = flattenEmailFields(doc);
  if (!fields && !emails.length) return bytes;
  const hyperlinks = Array.from(doc.getElementsByTagNameNS(word, "hyperlink"));
  for (const link of emails) {
    const id = link.getAttribute("Id");
    const address = link.getAttribute("Target")!.slice(7).toLowerCase();
    const targets = hyperlinks.filter(node => id && node.getAttributeNS(rel, "id") === id);
    if (!targets.length || targets.some(node => node.textContent?.trim().toLowerCase() !== address)) return bytes;
    for (const node of targets) {
      const parent = node.parentNode!;
      while (node.firstChild) parent.insertBefore(node.firstChild, node);
      parent.removeChild(node);
    }
    link.parentNode!.removeChild(link);
  }
  const xml = new XMLSerializer();
  zip.file(main,xml.serializeToString(doc));
  if (links && emails.length) zip.file(relationships,xml.serializeToString(links));
  return zip.generateAsync({type:"nodebuffer",compression:"DEFLATE"});
}
