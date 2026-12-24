import { XMLSerializer, type Document, type Element } from "@xmldom/xmldom";
import JSZip from "jszip";
import { ContractFileError } from "./contract-files";
import { validateOfficeZip } from "./shared/office-zip";
import { attachRelationship, parseWordXml, readWordPart, wordNamespaces } from "./shared/word-qr";

const { word, rel, packageRel } = wordNamespaces;
const settings = "word/settings.xml";
const relationships = "word/_rels/document.xml.rels";
const manifest = "[Content_Types].xml";
const types = "http://schemas.openxmlformats.org/package/2006/content-types";
const parts = /^word\/(document|header[^/]*|footer[^/]*|footnotes|endnotes|comments|numbering|styles|stylesWithEffects)\.xml$/i;
const tag = (node: Element | null) => node?.namespaceURI === word ? node.localName : "";
const child = (node: Element | undefined, name: string) =>
  node && Array.from(node.children).find(n => tag(n) === name);
const xml = new XMLSerializer();

function write(zip: JSZip, name: string, doc: Document) {
  zip.file(name, xml.serializeToString(doc), { date: zip.file(name)?.date, createFolders: false });
}

async function openWord(bytes: Buffer) {
  await validateOfficeZip(bytes, "docx");
  return JSZip.loadAsync(bytes);
}

// Một số DOCX do phần mềm khác xuất không có settings.xml. Khi đó phải
// khai báo cả quan hệ từ tài liệu chính và loại nội dung của phần mới.
async function createSettings(zip: JSZip) {
  const links = zip.file(relationships) ? await readWordPart(zip, relationships)
    : parseWordXml(`<Relationships xmlns="${packageRel}"/>`);
  const ct = await readWordPart(zip, manifest);
  const existing = Array.from(links.getElementsByTagNameNS(packageRel, "Relationship"))
    .find(link => link.getAttribute("Type") === rel + "/settings");
  if (existing && !["settings.xml", "/word/settings.xml"].includes(existing.getAttribute("Target") ?? ""))
    throw new ContractFileError("Không đọc được thiết lập theo dõi sửa đổi của Word.");
  if (!existing) {
    attachRelationship(links, "settings", "settings.xml");
    write(zip, relationships, links);
  }
  if (!Array.from(ct.getElementsByTagNameNS(types, "Override")).some(n => n.getAttribute("PartName") === "/" + settings)) {
    const override = ct.createElementNS(types, "Override");
    override.setAttribute("PartName", "/" + settings);
    override.setAttribute("ContentType", "application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml");
    ct.documentElement!.appendChild(override);
    write(zip, manifest, ct);
  }
  return parseWordXml(`<w:settings xmlns:w="${word}"/>`);
}

// Thứ tự phần tử trong CT_Settings. trackRevisions nằm ngay sau revisionView.
const beforeTracking = new Set([
  "writeProtection", "view", "zoom", "removePersonalInformation", "removeDateAndTime",
  "doNotDisplayPageBoundaries", "displayBackgroundShape", "printPostScriptOverText", "printFractionalCharacterWidth",
  "printFormsData", "embedTrueTypeFonts", "embedSystemFonts", "saveSubsetFonts", "saveFormsData",
  "mirrorMargins", "alignBordersAndEdges", "bordersDoNotSurroundHeader", "bordersDoNotSurroundFooter",
  "gutterAtTop", "hideSpellingErrors", "hideGrammaticalErrors", "activeWritingStyle", "proofState",
  "formsDesign", "attachedTemplate", "linkStyles", "stylePaneFormatFilter", "stylePaneSortMethod",
  "documentType", "mailMerge", "revisionView",
]);

export async function prepareIssuedLegalWord(bytes: Buffer): Promise<Buffer> {
  const zip = await openWord(bytes);
  const doc = zip.file(settings) ? await readWordPart(zip, settings) : await createSettings(zip);
  const root = doc.documentElement!;
  if (tag(root) !== "settings") throw new ContractFileError("Không đọc được thiết lập Word.");
  const flag = child(root, "trackRevisions");
  if (flag) {
    const val = flag.getAttributeNS(word, "val");
    if (!val || ["1", "true", "on"].includes(val)) return bytes;
    flag.removeAttributeNS(word, "val");
  } else {
    const next = Array.from(root.children).find(n => !beforeTracking.has(tag(n) ?? ""));
    root.insertBefore(doc.createElementNS(word, "w:trackRevisions"), next ?? null);
  }
  write(zip, settings, doc);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

const oldProperties = new Set([
  "rPrChange", "pPrChange", "sectPrChange", "tblPrChange", "tblPrExChange", "tblGridChange",
  "trPrChange", "tcPrChange", "numberingChange",
]);
const rangeMark = /^(?:moveFrom|moveTo|customXml(?:Ins|Del|MoveFrom|MoveTo))Range(?:Start|End)$/;
const revisions = new Set(["ins", "del", "moveFrom", "moveTo", "delText", "delInstrText", "cellIns", "cellDel", "cellMerge"]);
const word14 = "http://schemas.microsoft.com/office/word/2010/wordml";

function revision(n: Element) {
  const name = tag(n) ?? "";
  return revisions.has(name) || oldProperties.has(name) || rangeMark.test(name) ||
    (n.namespaceURI === word14 && /^(conflictIns|conflictDel|customXmlConflict.*Range(Start|End))$/.test(n.localName ?? ""));
}

function unsupported(): never {
  throw new ContractFileError("Chưa thể xử lý hết dấu sửa Track Changes. Trong Word, chọn Review → Accept → Accept All Changes, lưu bản sao rồi tải lại.");
}

// Dấu xóa nằm trên ký tự kết thúc đoạn: chuyển chữ sang trước nội dung
// đoạn sau, giữ kiểu của dấu đoạn còn lại. Không nối qua bảng hay ô khác.
function mergeParagraphs(parent: Element, deleted: Set<Element>) {
  const pending: Element[] = [];
  for (const node of Array.from(parent.children)) {
    if (tag(node) === "p" && deleted.has(node)) {
      pending.push(...Array.from(node.children).filter(n => tag(n) !== "pPr"));
      parent.removeChild(node);
    } else if (pending.length) {
      if (tag(node) === "p") {
        const first = Array.from(node.children).find(n => tag(n) !== "pPr");
        for (const item of pending) node.insertBefore(item, first ?? null);
        pending.length = 0;
      } else if (/^(bookmark(Start|End)|commentRange(Start|End)|proofErr)$/.test(tag(node) ?? "")) {
        pending.push(node);
      } else unsupported();
    }
  }
  if (pending.length) unsupported();
  if (tag(parent) === "tc" && !child(parent, "p"))
    parent.appendChild(parent.ownerDocument!.createElementNS(word, "w:p"));
}

// w:cellMerge ghi trạng thái mới bằng cont/rest, khác tên giá trị của w:vMerge.
function mergeCell(mark: Element, props: Element) {
  const next = mark.getAttributeNS(word, "vMerge");
  const prior = child(props, "vMerge");
  if (!next) {
    if (prior) props.removeChild(prior);
    return;
  }
  const value = next === "cont" ? "continue" : next === "rest" ? "restart" : undefined;
  if (!value) unsupported();
  const merge = prior ?? mark.ownerDocument!.createElementNS(word, "w:vMerge");
  merge.setAttributeNS(word, "w:val", value);
  if (!prior) {
    const after = Array.from(props.children).find(n => !["cnfStyle", "tcW", "gridSpan", "hMerge"].includes(tag(n) ?? ""));
    props.insertBefore(merge, after ?? null);
  }
}

function acceptPart(doc: Document) {
  const root = doc.documentElement!;
  const deleted = new Set<Element>();
  // Xử lý từ ngoài vào trong để bỏ cả lịch sử thuộc tính và nội dung đã
  // xóa. Một lần chèn vẫn có thể chứa lần xóa mới hơn của người khác.
  function visit(parent: Element) {
    const kind = tag(parent);
    const row = kind === "tr", cell = kind === "tc";
    const rowOrCell = row ? "tc" : kind === "tbl" ? "tr" : undefined;
    const hadChildren = rowOrCell && child(parent, rowOrCell);
    if ((row && child(child(parent, "trPr"), "del")) || (cell && child(child(parent, "tcPr"), "cellDel"))) {
      parent.parentNode!.removeChild(parent);
      return;
    }
    if (kind === "p") {
      const props = child(child(parent, "pPr"), "rPr");
      if (child(props, "del") || child(props, "moveFrom")) deleted.add(parent);
    }
    for (const n of Array.from(parent.children)) {
      const name = tag(n) ?? "";
      if (!revision(n)) {
        if (n.firstChild) visit(n);
        continue;
      }
      if (name === "ins" || name === "moveTo") {
        visit(n);
        while (n.firstChild) parent.insertBefore(n.firstChild, n);
      } else if (name === "cellMerge" && kind === "tcPr") {
        mergeCell(n, parent);
      } else if (!(name === "del" || name === "moveFrom" || name === "cellIns" ||
        oldProperties.has(name) || rangeMark.test(name))) {
        // Không tự đoán phần chữ phải giữ khi còn dấu xóa rời hoặc xung đột.
        unsupported();
      }
      parent.removeChild(n);
    }
    // Khi xóa hàng/cột cuối cùng, không để lại bảng hoặc hàng trống.
    if (rowOrCell && hadChildren && !child(parent, rowOrCell)) {
      if (child(parent, "sdt") || child(parent, "customXml")) return;
      parent.parentNode!.removeChild(parent);
    }
  }
  visit(root);
  // Các đoạn có thể vừa được đưa ra khỏi khối w:ins hoặc w:moveTo.
  for (const parent of new Set(Array.from(deleted, p => p.parentElement!))) mergeParagraphs(parent, deleted);
}

// Word có thể xóa cả liên kết hoặc chỉ xóa các run bên trong. Dọn đúng
// quan hệ email đã mất sau khi chấp nhận, giữ quan hệ còn dùng ở chỗ khác.
async function acceptDocument(zip: JSZip, doc: Document) {
  const links = Array.from(doc.getElementsByTagNameNS(word, "hyperlink"))
    .filter(n => n.firstChild && n.hasAttributeNS(rel, "id"));
  acceptPart(doc);
  if (!links.length || !zip.file(relationships)) return;
  const rels = await readWordPart(zip, relationships);
  const emails = new Map(Array.from(rels.getElementsByTagNameNS(packageRel, "Relationship"))
    .filter(n => n.getAttribute("Type") === rel + "/hyperlink" && n.getAttribute("TargetMode") === "External"
      && /^mailto:/i.test(n.getAttribute("Target") ?? ""))
    .map(n => [n.getAttribute("Id"), n]));
  if (!emails.size) return;
  const removed = new Set<Element>();
  for (const link of links) {
    const email = emails.get(link.getAttributeNS(rel, "id"));
    if (!email) continue;
    if (!link.children.length && !link.textContent?.trim()) link.parentNode?.removeChild(link);
    removed.add(email);
  }
  if (!removed.size) return;
  for (const node of Array.from(doc.getElementsByTagName("*"))) {
    const id = node.getAttributeNS(rel, "id");
    if (id && emails.has(id)) removed.delete(emails.get(id)!);
  }
  if (removed.size) {
    for (const email of removed) email.parentNode!.removeChild(email);
    write(zip, relationships, rels);
  }
}

function hasRevisions(doc: Document) {
  return Array.from(doc.getElementsByTagName("*")).some(revision);
}

export async function hasLegalWordTrackedChanges(bytes: Buffer): Promise<boolean> {
  const zip = await openWord(bytes);
  for (const part of zip.file(parts))
    if (hasRevisions(await readWordPart(zip, part.name))) return true;
  return false;
}

export async function assertCleanLegalWord(bytes: Buffer) {
  if (await hasLegalWordTrackedChanges(bytes)) unsupported();
}

// Chỉ chỉnh những phần XML liên quan trên bản sao. Ảnh, kiểu, liên kết,
// nội dung bình luận và tệp người dùng nộp không bị dựng lại từ văn bản.
export async function processLegalWordUpload(bytes: Buffer): Promise<{ bytes: Buffer; hasTrackedChanges: boolean }> {
  const zip = await openWord(bytes);
  let hasTrackedChanges = false;
  for (const part of zip.file(parts)) {
    const doc = await readWordPart(zip, part.name);
    if (part.name === "word/document.xml" && tag(doc.documentElement) !== "document") unsupported();
    if (!hasRevisions(doc)) continue;
    if (part.name === "word/document.xml") await acceptDocument(zip, doc);
    else acceptPart(doc);
    write(zip, part.name, doc);
    hasTrackedChanges = true;
  }
  // Bản cấp đã bật theo dõi sẵn. Tắt cờ này làm đổi tệp ngay cả khi chưa có dấu sửa.
  let removedTrackingSetting = false;
  if (zip.file(settings)) {
    const doc = await readWordPart(zip, settings);
    const flags = Array.from(doc.getElementsByTagNameNS(word, "trackRevisions"));
    if (flags.length) {
      for (const flag of flags) flag.parentNode!.removeChild(flag);
      write(zip, settings, doc);
      removedTrackingSetting = true;
    }
  }
  if (!hasTrackedChanges && !removedTrackingSetting) return { bytes, hasTrackedChanges };
  const clean = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  await assertCleanLegalWord(clean);
  return { bytes: clean, hasTrackedChanges };
}

export async function acceptLegalWord(bytes: Buffer): Promise<Buffer> {
  return (await processLegalWordUpload(bytes)).bytes;
}
