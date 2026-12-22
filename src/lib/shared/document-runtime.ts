import { DOCUMENT_LIMITS } from "./document-limits";
// Khai báo rõ các gói worker cần để Next đóng gói cả các thư viện liên quan.
import "docx";
import "exceljs";
import "pdf-lib";
import "@pdf-lib/fontkit";
import "jszip";
import "@xmldom/xmldom";
import "@napi-rs/canvas";
import path from "node:path";
import os from "node:os";
import { startFileWorker } from "./file-worker";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { access, mkdtemp, mkdir, readFile, writeFile, rm, stat } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import yauzl from "yauzl";
import { AttachmentError } from "./attachment";
import { validateOfficeZip } from "./office-zip";
import { parseWordXml, wordNamespaces } from "./word-qr";

export type PdfInfo = { pages: number; fields: { name: string; type: string; value?: string | boolean | string[]; options?: string[] }[] };
type OfficePrintOptions = {
  allowFooterPageNumber?: boolean | "complex";
  allowExcelPrintSettings?: boolean;
  exportBookmarkDestinations?: boolean;
};
export type DocumentWorkerResult = { bytes?: Uint8Array; extension?: string; note?: string; pdf?: PdfInfo; textPages?: string[]; pdfPage?: { page: number; totalPages: number; text: string; image: Uint8Array; needsVision: boolean }; error?: string };
export async function runDocumentWorker(name: string, input: unknown, sources: { bytes: Buffer }[] = []): Promise<DocumentWorkerResult> {
  let fontBytes: Buffer | undefined;
  if (name === "fill_pdf_form") {
    const candidates = [process.env.PDF_FONT_PATH, path.join(os.homedir(), "Applications/LibreOffice.app/Contents/Resources/fonts/truetype/NotoSans-Regular.ttf"), "/Applications/LibreOffice.app/Contents/Resources/fonts/truetype/NotoSans-Regular.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"].filter((x): x is string => Boolean(x));
    for(const file of candidates) {try {fontBytes=await readFile(file);break;}catch{/* Thử đường dẫn tiếp theo. */}}
  }
  return new Promise((resolve, reject) => {
    const worker = startFileWorker("document", { workerData: { name, input, sources, fontBytes, limits: DOCUMENT_LIMITS }, resourceLimits: { maxOldGenerationSizeMb: DOCUMENT_LIMITS.workers.documentMemoryMb } });
    let settled = false;
    const end = (result?: DocumentWorkerResult) => { if(settled)return;settled=true;clearTimeout(timer);void worker.terminate(); if(!result||result.error)reject(new AttachmentError(result?.error??"Đọc/ghi tài liệu vượt giới hạn thời gian hoặc bộ nhớ. Hãy chia nhỏ yêu cầu."));else resolve(result); };
    const timer = setTimeout(() => end(), DOCUMENT_LIMITS.workers.documentTimeoutMs);
    worker.once("message", end);worker.once("error", () => end());worker.once("exit", () => { if(!settled)end(); });
  });
}
const pageCode = /^\s*(?:PAGE|NUMPAGES)(?:\s+\\\*\s*(?:MERGEFORMAT|Arabic|Roman)){0,2}\s*$/i;

// Word có thể chia cùng một lệnh giữa nhiều đoạn instrText. Kiểm tra toàn bộ
// lệnh giữa begin và separate (hoặc end nếu chưa có kết quả), không sửa tệp gốc.
function onlyPageFieldsInFooter(xml: string) {
  if (xml.length > DOCUMENT_LIMITS.files.wordChars) return false;
  try {
    const { word } = wordNamespaces;
    const root = parseWordXml(xml).documentElement;
    if (root?.namespaceURI !== word || root.localName !== "ftr") return false;
    let field: { paragraph: typeof root; code: string; result: boolean } | null = null;
    for (const node of Array.from(root.getElementsByTagName("*"))) {
      const tag = node.localName ?? "";
      if (field && !field.result && tag === "t") return false;
      if (!/^(?:fldSimple|fldChar|instrText|delInstrText)$/i.test(tag)) continue;
      if (node.namespaceURI !== word) return false;
      if (tag === "fldSimple") {
        if (field || node.parentElement?.localName !== "p" || !pageCode.test(node.getAttributeNS(word, "instr") ?? "")) return false;
        continue;
      }
      const run = node.parentElement, paragraph = run?.parentElement;
      if (run?.localName !== "r" || paragraph?.localName !== "p" || (field && field.paragraph !== paragraph)) return false;
      if (tag === "instrText") {
        if (!field || field.result || node.childNodes.length !== 1 || node.firstChild?.nodeType !== 3) return false;
        field.code += node.textContent;
        if (field.code.length > 128) return false;
        continue;
      }
      if (tag !== "fldChar" || node.hasChildNodes()) return false;
      const type = node.getAttributeNS(word, "fldCharType");
      if (type === "begin" && !field) field = { paragraph, code: "", result: false };
      else if (type === "separate" && field && !field.result) field.result = true;
      else if (type === "end" && field && pageCode.test(field.code)) field = null;
      else return false;
    }
    return !field;
  } catch { return false; }
}

// Trước khi chỉnh hoặc xuất PDF, chặn liên kết ngoài, macro và đối tượng nhúng.
export async function validateEditableOffice(bytes: Buffer, kind: "docx" | "xlsx", simpleWorkbook = false, options: OfficePrintOptions = {}) {
  await validateOfficeZip(bytes, kind, options.allowExcelPrintSettings);
  await new Promise<void>((resolve, reject) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true }, (error, zip) => {
      if(error||!zip)return reject(new AttachmentError("Tệp Office không hợp lệ."));
      let done=false;
      const fail=()=>{if(!done){done=true;zip.close();reject(new AttachmentError("Tệp có liên kết ngoài, đối tượng nhúng hoặc cấu trúc nâng cao chưa hỗ trợ chỉnh/xuất. Hãy dùng bản chỉ có nội dung và bảng dữ liệu."));}};
      zip.on("error",fail);zip.on("end",()=>{if(!done){done=true;resolve();}});
      zip.on("entry",entry=>{
        if(/externalLinks|connections\.xml|embeddings|vba|activeX/i.test(entry.fileName)||(simpleWorkbook&&/charts|drawings|pivot|slicer/i.test(entry.fileName)))return fail();
        if(!/\.(xml|rels)$/i.test(entry.fileName)){zip.readEntry();return;}
        zip.openReadStream(entry,(err,stream)=>{if(err||!stream)return fail();const chunks:Buffer[]=[];stream.on("error",fail);stream.on("data",chunk=>chunks.push(chunk));stream.on("end",()=>{
          const xml=Buffer.concat(chunks).toString("utf8");
          const unsafeXml = /TargetMode\s*=\s*["']External|<!DOCTYPE|<!ENTITY|<(?:[\w.-]+:)?altChunk\b/i.test(xml);
          if (unsafeXml) return fail();
          const footer = kind === "docx" && /^word\/footer\d+\.xml$/.test(entry.fileName);
          // Các luồng in cũ chỉ cho phép trường PAGE đơn giản như trước.
          if (kind === "docx" && options.allowFooterPageNumber === "complex") {
            if (xml.includes("\0")) return fail();
            if (/<(?:[^\s<>:/]+:)?(?:fldSimple|fldChar|instrText|delInstrText)\b/i.test(xml)
              && (!footer || !onlyPageFieldsInFooter(xml))) return fail();
          } else {
            const inspected = footer && options.allowFooterPageNumber
              ? xml.replace(/<w:fldSimple\s+w:instr=(?:"PAGE"|'PAGE')\s*\/?>/g, "") : xml;
            if (/<(?:[\w.-]+:)?(?:instrText|fldSimple)\b/i.test(inspected)) return fail();
          }
          const encodedRelationship = /\.rels$/i.test(entry.fileName) && /&#/.test(xml);
          const formulas = [...xml.matchAll(/<(?:[\w.-]+:)?f(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w.-]+:)?f>/g)];
          const unsafeFormula = formulas.some(match => /&#|\[|\]|\||WEBSERVICE\s*\(|RTD\s*\(|HYPERLINK\s*\(|DDE\s*\(/i.test(match[1]));
          if (encodedRelationship || unsafeFormula) return fail();
          if(!done)zip.readEntry();
        });});
      });zip.readEntry();
    });
  });
}
const exec = promisify(execFile);
export async function officeExecutable() {
  const candidates = process.env.LIBREOFFICE_PATH ? [process.env.LIBREOFFICE_PATH] : [path.join(os.homedir(),"Applications/LibreOffice.app/Contents/MacOS/soffice"),"/Applications/LibreOffice.app/Contents/MacOS/soffice","/usr/bin/libreoffice","/usr/bin/soffice"];
  for(const candidate of candidates) {try{await access(candidate);return candidate;}catch{ /* Thử đường dẫn tiếp theo. */ }}
  throw new AttachmentError("Máy chủ chưa có LibreOffice. Cấu hình LIBREOFFICE_PATH để xuất PDF.");
}
export async function convertOfficeToPdf(bytes: Buffer, kind: "docx"|"xlsx", options?: OfficePrintOptions) {
  await validateEditableOffice(bytes, kind, false, options);
  const executable=await officeExecutable(), folder=await mkdtemp(path.join(os.tmpdir(),"sdg-ai-office-"));
  try {
    const profile=path.join(folder,"profile"),user=path.join(profile,"user"),out=path.join(folder,"out");await mkdir(user,{recursive:true});await mkdir(out);
    await writeFile(path.join(user,"registrymodifications.xcu"),'<?xml version="1.0"?><oor:items xmlns:oor="http://openoffice.org/2001/registry"><item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item><item oor:path="/org.openoffice.Office.Writer/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2</value></prop></item></oor:items>',{mode:0o600});
    const source=path.join(folder,`source.${kind}`);await writeFile(source,bytes,{mode:0o600});
    const filter = kind === "xlsx" ? "pdf:calc_pdf_Export" : options?.exportBookmarkDestinations
      ? 'pdf:writer_pdf_Export:{"ExportBookmarksToPDFDestination":{"type":"boolean","value":"true"}}'
      : "pdf:writer_pdf_Export";
    const args=[`-env:UserInstallation=${pathToFileURL(profile).href}`,"--headless","--nologo","--nodefault","--norestore","--convert-to",filter,"--outdir",out,source];
    // Không chuyển biến môi trường chứa khóa ERP sang LibreOffice. Trên macOS còn chặn kết nối mạng.
    const env={NODE_ENV: process.env.NODE_ENV ?? "production",PATH:"/usr/bin:/bin",HOME:folder,TMPDIR:folder,LANG:"en_US.UTF-8"};
    if(process.platform==="darwin")await exec("/usr/bin/sandbox-exec",["-p","(version 1)(allow default)(deny network-outbound (remote ip \"*:*\"))",executable,...args],{env,timeout:DOCUMENT_LIMITS.workers.officeTimeoutMs,killSignal:"SIGKILL",maxBuffer:DOCUMENT_LIMITS.workers.officeBufferBytes});
    else await exec(executable,args,{env,timeout:DOCUMENT_LIMITS.workers.officeTimeoutMs,killSignal:"SIGKILL",maxBuffer:DOCUMENT_LIMITS.workers.officeBufferBytes});
    const output=path.join(out,"source.pdf");if((await stat(output)).size>DOCUMENT_LIMITS.files.maxBytes)throw new AttachmentError(`PDF kết quả vượt ${DOCUMENT_LIMITS.files.maxBytes / 1024 / 1024} MiB.`);
    return await readFile(output);
  } catch(error) {if(error instanceof AttachmentError)throw error;throw new AttachmentError(`Không xuất được PDF. Kiểm tra LibreOffice hoặc chia nhỏ tài liệu; thời gian xử lý tối đa ${DOCUMENT_LIMITS.workers.officeTimeoutMs / 1000} giây.`);}
  finally {await rm(folder,{recursive:true,force:true});}
}
