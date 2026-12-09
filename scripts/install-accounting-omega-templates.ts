import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import JSZip from "jszip";
import { OMEGA_TEMPLATES } from "../src/lib/accounting-omega-templates";
import { omegaTemplateDirectory } from "../src/lib/accounting-omega-storage";

// Bản lưu của Kế toán chỉ chứa bốn sheet tiêu đề, dùng chung bảng chuỗi và style.
const sourceSha256 = "206be438f64444c95db831aaf98a9aecbc4a7338e8fbe8bd6b5ff362a97dfaf2";
const parser = new DOMParser();
const serializer = new XMLSerializer();

async function singleSheetPackage(source: Buffer, name: string) {
  const zip = await JSZip.loadAsync(source);
  async function editXml(file: string, edit: (doc: ReturnType<typeof parser.parseFromString>) => void) {
    const entry = zip.file(file);
    if (!entry) throw Error(`Thiếu thành phần Excel ${file}.`);
    const doc = parser.parseFromString(await entry.async("string"), "application/xml");
    edit(doc);
    zip.file(file, serializer.serializeToString(doc), { date: entry.date });
  }
  const removedIds = new Set<string>();
  const removedParts = new Set<string>();
  await editXml("xl/workbook.xml", doc => {
    const sheets = Array.from(doc.getElementsByTagName("sheet"));
    if (!sheets.some(sheet => sheet.getAttribute("name") === name)) throw Error(`Thiếu sheet ${name}.`);
    for (const sheet of sheets) {
      if (sheet.getAttribute("name") === name) continue;
      removedIds.add(sheet.getAttribute("r:id")!);
      sheet.parentNode!.removeChild(sheet);
    }
  });
  await editXml("xl/_rels/workbook.xml.rels", doc => {
    for (const link of Array.from(doc.getElementsByTagName("Relationship"))) {
      if (!removedIds.has(link.getAttribute("Id")!)) continue;
      const part = "xl/" + link.getAttribute("Target");
      removedParts.add("/" + part);
      zip.remove(part);
      link.parentNode!.removeChild(link);
    }
  });
  await editXml("[Content_Types].xml", doc => {
    for (const part of Array.from(doc.getElementsByTagName("Override"))) {
      if (removedParts.has(part.getAttribute("PartName")!)) part.parentNode!.removeChild(part);
    }
  });
  await editXml("docProps/app.xml", doc => {
    doc.getElementsByTagName("vt:i4")[0].textContent = "1";
    const titles = doc.getElementsByTagName("TitlesOfParts")[0].getElementsByTagName("vt:vector")[0];
    titles.setAttribute("size", "1");
    for (const title of Array.from(titles.getElementsByTagName("vt:lpstr"))) {
      if (title.textContent !== name) titles.removeChild(title);
    }
  });
  await editXml("xl/sharedStrings.xml", doc => {
    // Giữ chỉ số chuỗi của sheet gốc, bỏ thống kê tùy chọn của bộ bốn sheet.
    doc.documentElement!.removeAttribute("count");
    doc.documentElement!.removeAttribute("uniqueCount");
  });
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

async function main() {
  const [company, file, ...extra] = process.argv.slice(2);
  const companyId = Number(company);
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || !file || extra.length) {
    throw Error("Cú pháp: npx tsx scripts/install-accounting-omega-templates.ts <company-id> <workbook.xlsx>");
  }
  const source = await readFile(file);
  if (createHash("sha256").update(source).digest("hex") !== sourceSha256) {
    throw Error("File chưa khớp với bộ bốn biểu mẫu Omega gốc đã đối chiếu.");
  }
  const directory = omegaTemplateDirectory(companyId);
  await mkdir(path.dirname(directory), { recursive: true, mode: 0o700 });
  const staging = await mkdtemp(directory + ".tmp-");
  try {
    for (const template of OMEGA_TEMPLATES) {
      const bytes = await singleSheetPackage(source, template.sheetName);
      await writeFile(path.join(staging, template.code + ".xlsx"), bytes, { mode: 0o600 });
    }
    try {
      await rename(staging, directory);
    } catch (error) {
      if (!["EEXIST", "ENOTEMPTY"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
      // Có thể hai tiến trình cùng cài một bộ. Chỉ chấp nhận bộ đích đủ và trùng khớp.
      for (const { code } of OMEGA_TEMPLATES) {
        const name = code + ".xlsx";
        const existing = await readFile(path.join(directory, name));
        if (!existing.equals(await readFile(path.join(staging, name)))) {
          throw Error(`Mẫu ${code} đang lưu khác với bộ vừa tách. Hãy đối chiếu trước khi thay thế.`);
        }
      }
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  console.log(`Đã kiểm tra và cài đủ ${OMEGA_TEMPLATES.length} mẫu Omega cho công ty ${companyId}.`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Không thể cài biểu mẫu Omega.");
  process.exitCode = 1;
});
