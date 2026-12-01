import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { inspectWeeklyWorkbook, rollWeeklyWorkbook } from "../../src/lib/weekly-workbook";

const header = "(Từ ngày 28.12.2026 đến ngày 01.01.2027)";
async function report(twoSheets = false) {
  const book = new ExcelJS.Workbook();
  for (const name of twoSheets ? ["HCNS", "IT"] : ["HCNS"]) {
    const ws = book.addWorksheet(name, { pageSetup: { orientation: "landscape", fitToPage: true } });
    ws.mergeCells("B4:G4");
    ws.getCell("B4").value = {richText: [{text: "(Từ ngày 28.",font:{bold:true}}, {text: "12.2026 đến ngày 01.01.2027)"}]};
    ws.getCell("B4").alignment = { horizontal: "center" };
    ws.getCell("B5").value = "Nội dung công việc";
    ws.getCell("B6").value = {richText: [{text: "(Từ ngày 28.",font:{bold:true}}, {text: "12.2026 đến ngày 01.01.2027)"}]};
    ws.getCell("C7").value = new Date("2029-05-11T00:00:00Z");
    ws.getCell("E7").value = {formula:"SUM(1,2)", result:3};
    ws.getCell("H1").note = "Ghi chú tại đây";
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}
async function dateCells(date1904: boolean, useLabels: boolean) {
  const book = new ExcelJS.Workbook(); book.properties.date1904 = date1904;
  const ws = book.addWorksheet("HCNS");
  if (useLabels) { ws.getCell("B2").value = "Từ ngày"; ws.getCell("D2").value = "Đến ngày"; }
  ws.getCell("C2").value = new Date("2028-02-22T00:00:00Z");
  ws.getCell("C2").numFmt = "dd/mm/yyyy";
  ws.getCell("E2").value = new Date("2028-02-26T00:00:00Z");
  ws.getCell("E2").numFmt = "dd/mm/yyyy";
  ws.getCell("E3").value = { formula: "E2+1", result: 45555 };
  return Buffer.from(await book.xlsx.writeBuffer());
}

test("weekly copy patches only the header, preserves identical shared text, formatting, calculations and other package parts", async () => {
  const original = await report();
  const res = await rollWeeklyWorkbook(original, "BC HCNS (28.12.2026-01.01.2027).xlsx");
  assert.equal(res.filename, "BC HCNS (04.01.2027-08.01.2027).xlsx");
  assert.equal(res.sourceStart, "2026-12-28");
  assert.deepEqual(res.changes, [{ sheet:"HCNS",cell:"B4",before:header,after:"(Từ ngày 04.01.2027 đến ngày 08.01.2027)" }]);
  const [a,b] = await Promise.all([JSZip.loadAsync(original),JSZip.loadAsync(res.bytes)]);
  for (const entry of Object.values(a.files)) {
    if (entry.dir || ["xl/worksheets/sheet1.xml","xl/sharedStrings.xml"].includes(entry.name)) continue;
    assert.deepEqual(await b.file(entry.name)!.async("nodebuffer"), await entry.async("nodebuffer"), entry.name);
  }
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(res.bytes as unknown as Parameters<typeof book.xlsx.load>[0]);
  const ws = book.worksheets[0];
  assert.equal(ws.getCell("B4").text, res.changes[0].after);
  assert.equal(ws.getCell("B6").text, header);
  assert.equal((ws.getCell("B4").value as ExcelJS.CellRichTextValue).richText[0].font?.bold, true);
  assert.equal(ws.getCell("G4").master.address,"B4");
  assert.equal(ws.getCell("C7").value?.valueOf(),Date.parse("2029-05-11T00:00:00Z"));
  assert.equal(ws.getCell("E7").formula,"SUM(1,2)");
  assert.equal(ws.pageSetup.orientation,"landscape");
});
test("period selection reports ambiguity, checks actual dates and declines formula overwrites", async () => {
  const bytes = await report(true);
  assert.equal((await inspectWeeklyWorkbook(bytes)).candidates.length, 2);
  await assert.rejects(rollWeeklyWorkbook(bytes,"Báo cáo.xlsx"),/HCNS!B4.*IT!B4/);
  const explicit = await rollWeeklyWorkbook(bytes,"Báo cáo.xlsx",{sheet:"HCNS",cells:["B4"],targetStart:"2027-01-11"});
  assert.equal(explicit.targetEnd,"2027-01-15");
  await assert.rejects(rollWeeklyWorkbook(bytes,"Báo cáo.xlsx",{sheet:"IT",cells:["E7"]}),/công thức/);
  await assert.rejects(rollWeeklyWorkbook(bytes,"Báo cáo.xlsx",{sheet:"IT",targetStart:"2027-02-30"}),/chưa hợp lệ/);
  await assert.rejects(rollWeeklyWorkbook(bytes,"BC (01.12-05.12.2026).xlsx",{sheet:"IT"}),/khác kỳ/);
});
test("two real Excel date cells preserve values/types across leap day in either date system", async () => {
  for (const date1904 of [false,true]) {
    const original = await dateCells(date1904,true);
    const res = await rollWeeklyWorkbook(original,"Báo cáo.xlsx");
    assert.equal(res.targetStart,"2028-02-29");
    assert.equal(res.targetEnd,"2028-03-04");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(res.bytes as unknown as Parameters<typeof book.xlsx.load>[0]);
    assert.equal((book.worksheets[0].getCell("C2").value as Date).toISOString(),"2028-02-29T00:00:00.000Z");
    assert.equal((book.worksheets[0].getCell("E2").value as Date).toISOString(),"2028-03-04T00:00:00.000Z");
    assert.equal(book.worksheets[0].getCell("C2").numFmt,"dd/mm/yyyy");
    assert.equal(book.worksheets[0].getCell("E3").formula,"E2+1");
  }
});
test("dates without header markers need explicit cell coordinates", async () => {
  const original = await dateCells(false,false);
  assert.deepEqual((await inspectWeeklyWorkbook(original)).candidates,[]);
  await assert.rejects(rollWeeklyWorkbook(original,"BC.xlsx"),/Chưa nhận diện/);
  assert.equal((await rollWeeklyWorkbook(original,"BC.xlsx",{sheet:"HCNS",cells:["C2","E2"]})).sourceStart,"2028-02-22");
});
test("an isolated range attached to a work item in B2 is not mistaken for the week header", async () => {
  const book = new ExcelJS.Workbook();
  const ws = book.addWorksheet("Tiến độ");
  ws.getCell("A2").value = "Thay thế máy in";
  ws.getCell("B2").value = "28.12.2026 – 01.01.2027";
  const bytes = Buffer.from(await book.xlsx.writeBuffer());
  assert.deepEqual((await inspectWeeklyWorkbook(bytes)).candidates,[]);
  await assert.rejects(rollWeeklyWorkbook(bytes,"Báo cáo tuần.xlsx"),/Chưa nhận diện/);
  ws.getCell("A2").value = null;
  ws.getCell("A1").value = "BÁO CÁO CÔNG VIỆC TUẦN";
  assert.equal((await inspectWeeklyWorkbook(Buffer.from(await book.xlsx.writeBuffer()))).candidates[0]?.start,"2026-12-28");
});
test("updates recognized ISO week numbers in the title and filename across a year boundary", async () => {
  const book = new ExcelJS.Workbook();
  const ws = book.addWorksheet("Báo cáo");
  ws.getCell("B3").value = "Tuần 53 năm 2026 (28.12.2026 – 01.01.2027)";
  const res = await rollWeeklyWorkbook(Buffer.from(await book.xlsx.writeBuffer()), "HCNS tuần 53 năm 2026.xlsx");
  assert.equal(res.filename, "HCNS tuần 01 năm 2027.xlsx");
  assert.equal(res.changes[0].after, "Tuần 01 năm 2027 (04.01.2027 – 08.01.2027)");
});
