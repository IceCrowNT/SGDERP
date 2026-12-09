import { test } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { hasCurrentWorkflowFooter, updateArchivedWorkflowFooter } from "../../src/lib/workflow-output-footer";
import { renderWorkflowOutputWord, type WorkflowOutputWordData } from "../../src/lib/workflow-output-word";

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const data: WorkflowOutputWordData = {
  recordUrl: "https://erp.example/workflows/17", workflowName: "Mua sắm", code: "QT-17", createdAt: "28/11/2026", requester: "An",
  department: "HCNS", status: "Hoàn tất", issuedAt: "30/11/2026", title: "Mua RAM",
  content: "Máy A & B\nMáy <C> {{ma_ho_so}}", result: "Đã chọn báo giá",
  steps: [
    { name: "Duyệt", actor: "Hà", at: "09:00", result: "Trả bổ sung" },
    { name: "Duyệt", actor: "Hà", at: "10:00", result: "Chấp thuận" },
  ],
};

async function fixture() {
  // Simulate Word splitting a placeholder between runs when a user edits the template.
  const field = (key: string) => `<w:p><w:r><w:t>{{</w:t></w:r><w:r><w:t>${key}}}</w:t></w:r></w:p>`;
  const fields = ["ten_quy_trinh", "ma_ho_so", "ngay_lap", "nguoi_lap", "phong_ban", "trang_thai", "ngay_xuat", "tieu_de", "noi_dung", "ket_qua_ho_so"].map(field);
  const cells = ["buoc_xu_ly", "nguoi_xu_ly", "thoi_diem", "ket_qua_buoc"].map(key => `<w:tc>${field(key)}</w:tc>`);
  const table = `<w:tbl><w:tr><w:tc><w:p/></w:tc></w:tr><w:tr>${cells.join("")}</w:tr></w:tbl>`;
  const zip = new JSZip();
  zip.file("word/_rels/document.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>');
  zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  zip.file("word/document.xml", `<w:document xmlns:w="${word}"><w:body>${fields.join("")}${table}<w:sectPr/></w:body></w:document>`);
  zip.file("word/styles.xml", "original styles");
  return zip;
}

test("fills split Word fields once and preserves the order of every visit to the same step", async () => {
  const zip = await fixture();
  const template = await zip.generateAsync({ type: "nodebuffer" });
  const result = await JSZip.loadAsync(await renderWorkflowOutputWord(template, data));
  const doc = new DOMParser().parseFromString(await result.file("word/document.xml")!.async("string"), "application/xml");
  const rows = Array.from(doc.getElementsByTagNameNS(word, "tr"));
  assert.deepEqual(rows.slice(1).map(row => row.textContent), ["DuyệtHà09:00Trả bổ sung", "DuyệtHà10:00Chấp thuận"]);
  assert.equal(doc.getElementsByTagNameNS(word, "br").length, 1);
  assert.match(doc.documentElement!.textContent!, /Máy A & BMáy <C> \{\{ma_ho_so\}\}/);
  assert.equal(await result.file("word/styles.xml")!.async("string"), "original styles");
  assert.match(await zip.file("word/document.xml")!.async("string"), /buoc_xu_ly/);
});

test("a missing required field fails the export instead of producing an incomplete slip", async () => {
  const zip = await fixture();
  const xml = await zip.file("word/document.xml")!.async("string");
  zip.file("word/document.xml", xml.replace("ket_qua_ho_so", "ma_ho_so"));
  await assert.rejects(renderWorkflowOutputWord(await zip.generateAsync({ type: "nodebuffer" }), data), /thiếu trường ket_qua_ho_so/);
});


test("adds one right-aligned workflow QR to each page variant of a template without a footer", async () => {
  const zip = await fixture();
  const first = await renderWorkflowOutputWord(await zip.generateAsync({ type: "nodebuffer" }), data);
  const url = "http://localhost:4000/workflows/17";
  const updated = await updateArchivedWorkflowFooter(first, url);
  assert.ok(await hasCurrentWorkflowFooter(updated, url));
  assert.ok(await hasCurrentWorkflowFooter(first, data.recordUrl));
  assert.equal(await hasCurrentWorkflowFooter(updated, data.recordUrl), false);
  const archive = await JSZip.loadAsync(updated);
  const parse = async (name: string) => new DOMParser().parseFromString(await archive.file(name)!.async("string"), "application/xml");
  const body = await parse("word/document.xml");
  const references = Array.from(body.getElementsByTagNameNS(word, "footerReference"));
  assert.deepEqual(references.map(r => r.getAttributeNS(word, "type")).sort(), ["default", "even", "first"]);
  const footer = await parse("word/footer1.xml");
  const paragraphs = Array.from(footer.getElementsByTagNameNS(word, "p"));
  assert.equal(paragraphs.length, 1);
  assert.equal(paragraphs[0].getElementsByTagNameNS(word, "jc")[0]?.getAttributeNS(word, "val"), "right");
  assert.equal(paragraphs[0].getElementsByTagNameNS(word, "drawing").length, 1);
});

test("four signing cells retain their roles and contain a personal QR only for a recorded signer", async () => {
  const labels = ["Người tạo đơn", "Trưởng phòng", "Kế toán trưởng", "Tổng giám đốc"];
  const signatures = labels.map((label, i) => ({
    label,
    signer: i === 2 ? null : { employeeId: i + 1, name: "Nhân sự <" + i + ">", at: "08:40 3/12/2026" },
  }));
  const zip = await fixture();
  const bytes = await renderWorkflowOutputWord(await zip.generateAsync({ type: "nodebuffer" }), { ...data, signatures });
  const result = await JSZip.loadAsync(bytes);
  const doc = new DOMParser().parseFromString(await result.file("word/document.xml")!.async("string"), "application/xml");
  const cells = Array.from(doc.getElementsByTagNameNS(word, "tbl")[1].getElementsByTagNameNS(word, "tc"));
  assert.equal(doc.getElementsByTagNameNS(word, "tbl")[1].getElementsByTagNameNS(word, "tr").length, 2);
  assert.deepEqual(cells.map(cell => cell.getElementsByTagNameNS(word, "t")[0].textContent), labels);
  assert.deepEqual(cells.map(cell => cell.getElementsByTagNameNS(word, "drawing").length), [1, 1, 0, 1]);
  assert.match(cells[0].textContent!, /Nhân sự <0>\s+08:40/);
  assert.match(cells[2].textContent!, /Chưa ký/);
});
