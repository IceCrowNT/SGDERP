import { test } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { renderWorkflowOutputWord, type WorkflowOutputWordData } from "../../src/lib/workflow-output-word";

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const data: WorkflowOutputWordData = {
  workflowName: "Mua sắm", code: "QT-17", createdAt: "28/11/2026", requester: "An",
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
  zip.file("word/document.xml", `<w:document xmlns:w="${word}"><w:body>${fields.join("")}${table}</w:body></w:document>`);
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
