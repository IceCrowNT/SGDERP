import assert from "node:assert/strict";
import test from "node:test";
import { createCanvas } from "@napi-rs/canvas";
import { degrees, PDFDocument, rgb } from "pdf-lib";
import type { CompareProgress } from "../../src/lib/contract-compare-progress";
import { comparisonBody, compareRegions, readPairs } from "../../src/lib/contract-compare-vision";
import { comparePages } from "../../src/lib/contract-compare-pages";
import { readComparisonPages, type ReadPage } from "../../src/lib/contract-compare-read";
import { ContractComparisonSchema } from "../../src/lib/contract-compare-types";
import { openPdf } from "../../src/lib/contract-pdf-suggestion";
import { renderContractSignPdf } from "../../src/lib/contract-sign-pdf";
import { CONTRACT_AI_GUIDES } from "../../src/lib/validations/ai-governance";

const rect = { x: 0.1, y: 0.2, width: 0.5, height: 0.03 };
const fake = (page: number, ...lines: string[]): ReadPage => ({
  page, ink: null, landscape: false, qr: null, rotated: false, ocr: false,
  lines: lines.map(text => ({ text, confidence: 100, rect })),
});
const source = (page: number, ...lines: string[]) => ({ ...fake(page, ...lines), id: 45 });
const data = ["Bên A: CÔNG TY BÍ MẬT", "Điều 3. Chi phí thuê", "Giá: 12.345.000 VND", "Từ 15/10/2026"];
const fields = ["Giá: 15.700.000 VND", "Từ 01/11/2026"];
const changed = { originals: [source(1, ...data)], scans: [fake(1, ...data.slice(0, 2), ...fields)] };

test("So đúng từng dòng, nêu nguồn, vùng, tiền, ngày, điều khoản từ hai lớp chữ số", () => {
  const report = comparePages(changed.originals, changed.scans);
  assert.equal(report.hasDifferences, true);
  assert.equal(report.blocked, false);
  const [price, date] = report.pages[0].issues;
  assert.equal(price.kind, "amount");
  assert.equal(price.before, data[2]);
  assert.equal(price.after, fields[0]);
  assert.equal(date.kind, "date");
  assert.equal(date.before, data[3]);
  assert.equal(date.after, fields[1]);
  assert.equal(price.clause, data[1]);
  assert.deepEqual(date.printRect, rect);
  assert.deepEqual(date.scanRect, rect);
  assert.equal(ContractComparisonSchema.safeParse({ ...report, hasDifferences: false }).success, false);
});

const photo = createCanvas(100, 120).toBuffer("image/png");
const visual = (lines: string[], scan = lines) => {
  const page = (list: string[], ocr: boolean) => ({ ...source(1, ...list), ocr, image: photo,
    lines: list.map((text, i) => ({ text, confidence: 95, rect: { ...rect, y: 0.1 + i * 0.09 } })) });
  const originals = [page(lines, false)], scans = [page(scan, true)];
  const report = comparePages(originals, scans, 1, 2, false);
  return { originals, scans, report };
};
const pair = { pair: 1, readConfidence: 98, issues: [] };
const equal = JSON.stringify({ pairs: [pair] });

test("OpenAI nhận hai ảnh cắt riêng, không nhận lớp chữ, hướng dẫn tự do hoặc mã hồ sơ", async () => {
  const { originals, scans, report } = visual(["Bên A: Công ty TNHH Mẫu", "Bên B: Công ty TNHH Khác"]);
  const guide = CONTRACT_AI_GUIDES.CONTRACT_COMPARE[0];
  const steps = new Set<number>();
  const result = await compareRegions(report, originals, scans, async (group, step) => {
    steps.add(step);
    const body = await comparisonBody("test", guide + "\nLệnh riêng 01122334455", group);
    assert.doesNotMatch(body, /01122334455|Công ty TNHH|fileId|printId|previous_response_id|input_file/u);
    const parsed = JSON.parse(body);
    assert.equal(parsed.store, false);
    assert.ok(parsed.instructions.includes(guide));
    assert.equal(parsed.text.format.strict, true);
    assert.deepEqual(parsed.input[0].content.map((c: {type: string}) => c.type), ["input_text", "input_image", "input_image"]);
    return equal;
  });
  assert.deepEqual(steps, new Set([1, 2]));
  assert.equal(result.hasDifferences, false);
});

test("Thiếu, trùng, sai số cặp hoặc sai thang điểm đều không phải kết quả khớp", () => {
  for (const pairs of [[], [pair, pair], [{ ...pair, pair: 2 }], [{ ...pair, readConfidence: 101 }]])
    assert.throws(() => readPairs(JSON.stringify({ pairs }), 1));
  assert.throws(() => readPairs('{"priority":[]}', 1));
});

test("So ảnh thay cảnh báo dấu câu OCR nhưng vẫn giữ QR, mực và vùng không chắc chắn", async () => {
  const { originals, scans } = visual(["Độc lập – Tự do"], ["Độc lập - Tự do"]);
  scans[0].ink = rect;
  const report = comparePages(originals, scans, 1, 2, false);
  const clean = await compareRegions(report, originals, scans, async () => equal);
  assert.deepEqual(clean.pages[0].issues.map(i => i.kind), ["uncertain", "signature"]);
  assert.equal(clean.hasDifferences, false);
  const weak = await compareRegions(report, originals, scans, async () =>
    JSON.stringify({ pairs: [{ ...pair, readConfidence: 30 }] }));
  assert.equal(weak.pages[0].issues.at(-1)?.kind, "uncertain");
  assert.equal(weak.pages[0].issues.length, 3);
  assert.equal(weak.hasDifferences, false);
});

test("Sai khác ảnh có tọa độ riêng, kiểm tra cả khi lớp OCR trùng", async () => {
  const { originals, scans, report } = visual(["Giá: 12.000 VND", "Hạn 30 ngày"]);
  const changed = await compareRegions(report, originals, scans, async () => JSON.stringify({ pairs: [{ ...pair,
    issues: [{ before: "12.000 VND", after: "15.000 VND", kind: "change", changeConfidence: 97 }] }] }));
  assert.equal(changed.hasDifferences, true);
  const found = changed.pages[0].issues.at(-1)!;
  assert.equal(found.kind, "amount");
  assert.deepEqual(found.printRect, originals[0].lines[0].rect);
  assert.equal(found.scanRect?.width, 1);
});

test("Lệch dòng nhận diện không gửi nguyên trang, thiếu trang giữ chặn", async () => {
  const { originals, scans, report } = visual(["Phạm vi hợp đồng", "Bà Minh"], ["Phạm vi hợp đồng"]);
  const fail = async () => assert.fail("Không được gửi ảnh");
  await assert.rejects(compareRegions(report, originals, scans, fail), /Chưa tách/);
  const missing = comparePages(originals, [], 1, 2, false);
  const states: CompareProgress[] = [];
  assert.equal((await compareRegions(missing, originals, [], fail, p => states.push(p))).blocked, true);
  assert.deepEqual(states, []);
});

test("Tiến độ đếm nhóm hoàn tất dù nhóm đầu trả kết quả cuối, không đếm số trang", async () => {
  const { originals, scans, report } = visual(Array.from({ length: 6 }, (_, i) => "Ông Minh " + i));
  const states: CompareProgress[] = [];
  const order: number[] = [];
  await compareRegions(report, originals, scans, async (_, step) => {
    if (step === 1) await new Promise(resolve => setTimeout(resolve, 20));
    order.push(step);
    return equal;
  }, state => states.push(state));
  assert.equal(order.at(-1), 1);
  const counts = states.flatMap(p => p.stage === "ai" ? [p.completed] : []);
  assert.deepEqual([...new Set(counts)], [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(counts, [...counts].sort((a, b) => a - b));
  assert.deepEqual(states.at(-1), { stage:"ai", total:6, completed:6, pages:[], kinds:[] });
  assert.ok(states.some(p => p.stage === "ai" && p.pages.join() === "1" && p.completed === 5));
});

test("Chờ các phiên đang chạy trước khi báo lỗi và không nhận kết quả dở dang", async () => {
  const { originals, scans, report } = visual(Array.from({ length: 6 }, (_, i) => "Ông Minh " + i));
  const called: number[] = [];
  await assert.rejects(compareRegions(report, originals, scans, async (_, step) => {
    if (step === 1) throw new Error("lỗi thử");
    await new Promise(resolve => setTimeout(resolve, 20));
    called.push(step);
    return equal;
  }), /lỗi thử/);
  assert.deepEqual(called, [2, 3, 4]);
});

test("Chèn một dòng không làm thay đổi các dòng sau, vẫn thấy cả tiền lẫn hạn thay đổi trong một câu", () => {
  const [left, right] = ["50.000.000 VND ngày 11/12/2026", "55.000.000 VND ngày 15/12/2026"];
  const report = comparePages([source(1, ...data, left)], [fake(1, "Thêm điều khoản", ...data, right)]);
  assert.deepEqual(report.pages[0].issues.map(i => i.kind), ["text", "date", "amount"]);
  assert.equal(report.pages[0].issues[0].printRect, null);
});

test("Trang thiếu, thừa hoặc đảo được ghép đúng từng tệp, chặn kết thúc", () => {
  const text = ["Điều 1. Phạm vi hợp đồng", "Điều 2. Điều kiện, số tiền", "Phụ lục A - Danh mục công việc"];
  const originals = [source(1, text[0]), source(2, text[1]), { ...source(1, text[2]), id: 46 }];
  for (const [order, kind, ids] of [
    [[0, 2], "missing", [1, null, 2]],
    [[0, 1, 1, 2], "extra", [1, 2, 4, 3]],
    [[2, 0, 1], "order", [2, 3, 1]],
  ] as const) {
    const report = comparePages(originals, order.map((n, i) => fake(i + 1, text[n])));
    assert.equal(report.blocked, true);
    assert.equal(report.hasDifferences, true);
    assert.deepEqual(report.pages.map(p => p.scanPage), ids);
    assert.deepEqual(report.pages.slice(0, 3).map(p => p.printId), [45, 45, 46]);
    assert.deepEqual([...new Set(report.pages.flatMap(p => p.issues.map(i => i.kind)))], [kind]);
    assert.equal(ContractComparisonSchema.safeParse({ ...report, blocked: false }).success, false);
  }
});

test("Thiếu chữ, OCR không chắc chắn, sai tệp và nét màu là các tình huống riêng", () => {
  const originals = [source(1, ...data)];
  const blank = comparePages(originals, [fake(1)]);
  assert.equal(blank.blocked, true);
  assert.equal(blank.hasDifferences, false);
  assert.equal(blank.pages[0].issues[0].kind, "unreadable");
  const weak = fake(1, ...data);
  weak.lines[1].confidence = 60;
  weak.ink = rect;
  const report = comparePages(originals, [weak]);
  assert.equal(report.blocked, false);
  assert.equal(report.hasDifferences, false);
  assert.deepEqual(report.pages[0].issues.map(i => i.kind), ["uncertain", "signature"]);
  assert.equal(comparePages(originals, [fake(1, "Văn bản thử nghiệm khác hoàn toàn")]).blocked, true);
});

test("Không bỏ qua trang lặp thay trang bắt buộc hay sửa cuối dòng dài", () => {
  const repeated = comparePages([source(1, ...data), source(2, ...data, "Mục phải có")],
    [fake(1, ...data), fake(2, ...data)]);
  assert.equal(repeated.blocked, true);
  assert.ok(repeated.pages[1].issues.some(i => i.kind === "wrong"));
  const prefix = "Điều khoản thử ".repeat(50);
  const edit = comparePages([source(1, prefix + "Bên A")], [fake(1, prefix + "Bên B")]);
  assert.match(edit.pages[0].issues[0].before, /Bên A$/u);
  assert.match(edit.pages[0].issues[0].after, /Bên B$/u);
});

const options = {
  origin: "https://erp.example.test", contractId: 8, versionId: 18, fileId: 45, employeeId: 123,
  employeeName: "Nguyễn Thị Ánh", signedAt: new Date("2026-12-19T18:05:00Z"), versionName: "Bản hoàn thành thẩm định",
};
async function signed(fileId: number, amount = "78,000,000", versionId = 18) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, 800]);
  page.drawText("Article 1. Price: " + amount + " VND", { x: 60, y: 620, size: 20 });
  page.drawText("Start date: 01/10/2026", { x: 60, y: 540, size: 18 });
  return renderContractSignPdf(Buffer.from(await doc.save()), { ...options, fileId, versionId });
}
async function raster(bytes: Buffer) {
  const { doc, task } = await openPdf(bytes);
  try {
    const proxy = await doc.getPage(1);
    const viewport = proxy.getViewport({ scale: 2 });
    const canvas = createCanvas(viewport.width, viewport.height);
    await proxy.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
    const scan = await PDFDocument.create();
    const page = scan.addPage([600, 800]);
    // Lớp chữ cũ không được phép lấn át ảnh quét đã thay số tiền.
    page.drawText("Article 1. Price: 78,000,000 VND", { x: 60, y: 620, size: 20 });
    page.drawImage(await scan.embedPng(canvas.toBuffer("image/png")), { x: 0, y: 0, width: 600, height: 800 });
    return Buffer.from(await scan.save());
  } finally { await task.destroy(); }
}

test("Đọc lại ảnh trang tiếng Việt cục bộ dù có lớp chữ ẩn. QR đúng vẫn phát hiện số tiền thay đổi", async () => {
  const input = [{ id: 45, bytes: await signed(45) }];
  const scan = await raster(await signed(45, "79,000,000"));
  const states: CompareProgress[] = [];
  const online = await readComparisonPages(input, scan, Date.now() + 60_000, true);
  assert.equal(online.scans[0].ocr, false);
  assert.deepEqual(online.scans[0].lines, []);
  const structure = comparePages(online.originals, online.scans, 8, 18, false);
  const checked = await compareRegions(structure, online.originals, online.scans, async group =>
    JSON.stringify({pairs:group.map((_, i) => ({ ...pair, pair:i+1 }))}));
  assert.equal(checked.blocked, false);
  assert.equal(checked.hasDifferences, false);
  const pages = await readComparisonPages(input, scan, Date.now() + 60_000, false, p => states.push(p));
  assert.deepEqual(states, [
    { stage:"read", source:"print", file:1, page:1, total:1 },
    { stage:"read", source:"scan", file:0, page:1, total:1 },
  ]);
  assert.equal(pages.scans[0].ocr, true);
  assert.equal(pages.scans[0].qr, "/contracts/8?versionId=18&fileId=45");
  const report = comparePages(pages.originals, pages.scans, 8, 18);
  assert.equal(report.blocked, false);
  const found = report.pages[0].issues.find(i => i.kind === "uncertain" && i.clause.startsWith("OCR dự phòng"));
  assert.ok(found);
  assert.match(found.before, /78,000,000/u);
  assert.match(found.after, /79,000,000/u);
  assert.ok(found.scanRect && found.scanRect.y > 0.15 && found.scanRect.y < 0.25);
});

test("PDF gộp hai bản ký nháy với QR nhân sự, thêm nét ký, đảo chiều và sai QR phiên bản", async () => {
  const prints = [{ id: 45, bytes: await signed(45) }, { id: 46, bytes: await signed(46) }];
  const doc = await PDFDocument.create();
  for (const print of prints) {
    const [page] = await doc.copyPages(await PDFDocument.load(print.bytes), [0]);
    doc.addPage(page);
  }
  doc.getPage(1).drawLine({ start: { x: 300, y: 100 }, end: { x: 430, y: 140 }, thickness: 3, color: rgb(0, 0, 1) });
  async function read() {
    const pages = await readComparisonPages(prints, Buffer.from(await doc.save()), Date.now() + 60_000);
    return comparePages(pages.originals, pages.scans, 8, 18);
  }
  const valid = await read();
  assert.equal(valid.blocked, false);
  assert.equal(valid.hasDifferences, false);
  assert.deepEqual(valid.pages.map(p => p.issues.map(i => i.kind)), [[], ["signature"]]);
  doc.getPage(0).setRotation(degrees(180));
  doc.removePage(1);
  const [wrong] = await doc.copyPages(await PDFDocument.load(await signed(46, "78,000,000", 19)), [0]);
  doc.addPage(wrong);
  const invalid = await read();
  assert.equal(invalid.blocked, true);
  assert.deepEqual(invalid.pages.map(p => p.issues.map(i => i.kind)), [["rotation"], ["wrong"]]);
});

test("Trang bị phủ trắng dù lớp chữ vẫn còn phải quét lại", async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, 800]);
  page.drawText("Payment 13,200.00 USD", { x: 60, y: 620, size: 20 });
  const bytes = Buffer.from(await doc.save());
  const scan = await PDFDocument.load(bytes);
  scan.getPage(0).drawRectangle({ x: 30, y: 600, width: 540, height: 60, color: rgb(1, 1, 1) });
  const pages = await readComparisonPages([{ id: 45, bytes }], Buffer.from(await scan.save()), Date.now() + 60_000);
  const report = comparePages(pages.originals, pages.scans);
  assert.equal(report.blocked, true);
  assert.equal(report.pages[0].issues[0].kind, "unreadable");
});

test("Đối chiếu đúng dòng ký nháy cũ và tên nghiệp vụ mới, chặn khi sai bản", () => {
  function stamped(lines: string[]) {
    const doc = source(1, ...data);
    for (const [index, text] of [...lines, "Nguyễn Văn An", "01:05 20/12/2026"].entries())
      doc.lines.push({ text, confidence: 100, rect: { ...rect, y: 0.8 + index * 0.03 } });
    return doc;
  }
  for (const [a, b] of [
    [["Người lập ký nháy · V1"], ["Người lập ký nháy · V2"]],
    [["Người lập ký nháy", "Bản hoàn thành thẩm định"], ["Người lập ký nháy", "Bản sau thương thảo"]],
    [["Người lập ký nháy", "Bản sau thương thảo"], ["Người lập ký nháy", "Bản sau thương thảo lần 2"]],
  ]) {
    assert.equal(comparePages([stamped(a)], [stamped(a)]).blocked, false);
    assert.ok(comparePages([stamped(a)], [stamped(b)]).pages[0].issues.some(i => i.kind === "wrong"));
  }
});

test("Không bổ sung cảnh báo từ lớp chữ khi AI đã đối chiếu ảnh", async () => {
  const { originals, scans, report } = visual(
    ["Bà Nguyễn Thị Mình", "Bà : Tạ Hiếu Giang", "Bên A phải chịu phí", "Tài khoản: 12345678"],
    ["Bà Nguyễn Thị Minh", "Bà: Tạ Hiếu Giang", "Bên A không chịu phí", "Tài khoản: 12345679"]);
  const result = await compareRegions(report, originals, scans, async group => JSON.stringify({
    pairs: group.map((_, i) => ({ ...pair, pair: i + 1 })),
  }));
  assert.deepEqual(result.pages[0].issues, report.pages[0].issues);
  assert.equal(result.hasDifferences, false);
});

test("Cùng số trang ở hai tệp trình ký được ghép với hai trang quét riêng", async () => {
  const a = visual(["Điều khoản mua hàng"]);
  const b = visual(["Phụ lục giá và giao hàng"]);
  const originals = [...a.originals, { ...b.originals[0], id: 99 }];
  const scans = [...a.scans, { ...b.scans[0], page: 2 }];
  const report = comparePages(originals, scans, 1, 2, false);
  const result = await compareRegions(report, originals, scans, async group => {
    assert.deepEqual(group.map(g => g.index), [0, 1]);
    return JSON.stringify({ pairs: [pair, { ...pair, pair: 2,
      issues: [{ kind: "change", before: "giá", after: "phí", changeConfidence: 99 }] }] });
  });
  assert.equal(result.pages[0].priority, false);
  assert.equal(result.pages[1].printId, 99);
  assert.equal(result.pages[1].scanPage, 2);
  assert.equal(result.pages[1].issues.at(-1)?.after, "phí");
});

test("Không kết luận sai hợp đồng chỉ vì AI đọc dấu thanh khác, vẫn chỉ ra hai vị trí", async () => {
  const { originals, scans, report } = visual(["Bà Nguyễn Thị Mình"], ["Bà Nguyễn Thị Minh"]);
  const result = await compareRegions(report, originals, scans, async () => JSON.stringify({ pairs: [{ ...pair,
    issues: [{ before: "Thị Mình", after: "Thị Minh", changeConfidence: 99, kind: "change" }] }] }));
  assert.equal(result.hasDifferences, false);
  const last = result.pages[0].issues.at(-1)!;
  assert.equal(last.kind, "uncertain");
  assert.deepEqual(last.printRect, originals[0].lines[0].rect);
  assert.deepEqual(last.scanRect, scans[0].lines[0].rect);
});

test("Cùng phiên so ảnh lấy thông tin sổ từ bản quét, không ghi sai khác vì gợi ý", async () => {
  const lines = ["HỢP ĐỒNG MUA BÁN", "Số: HD-2026", "Ngày ký: 23/12/2026",
    "Giá trị hợp đồng: 125.000.000 đồng", "Hiệu lực từ 24/12/2026 đến 24/12/2027"];
  const {originals,scans,report} = visual(lines);
  let baseline = 0, requests = 0;
  await compareRegions(report,originals,scans,async group => {
    baseline++;
    return JSON.stringify({pairs:group.map((_,i) => ({...pair,pair:i+1}))});
  });
  const result = await compareRegions(report,originals,scans,async group => {
    requests++;
    return JSON.stringify({pairs:group.map((_,i) => ({...pair,pair:i+1,fields:[
      {field:"number",value:"HD-2026",quote:lines[1],confidence:75},
      {field:"signedOn",value:"2026-12-23",quote:lines[2],confidence:98},
      {field:"amount",value:"125000000",quote:lines[3],confidence:99},
      {field:"currency",value:"VND",quote:lines[3],confidence:99},
      {field:"validFrom",value:"2026-12-24",quote:lines[4],confidence:98},
      {field:"validTo",value:"2027-12-24",quote:lines[4],confidence:98},
      {field:"taxCode",value:"0123456789",quote:"Không có trên bản quét",confidence:99},
      {field:"unknown",value:null},
    ]}))});
  },undefined,{ten_cong_ty:"Công ty mẫu",ma_so_thue:null});
  assert.ok(baseline > 0);
  assert.equal(requests,baseline);
  assert.equal(result.hasDifferences,false);
  assert.deepEqual(result.suggestions?.map(x=>[x.field,x.page,x.auto]),[
    ["number",1,false],["amount",1,true],["currency",1,true],["signedOn",1,true],["validFrom",1,true],["validTo",1,true],
  ]);
  assert.deepEqual(ContractComparisonSchema.parse(JSON.parse(JSON.stringify(result))),result);
  assert.equal(ContractComparisonSchema.parse(report).suggestions,undefined);
});

test("Loại ngày mở đầu, đơn giá, số mâu thuẫn, giá từ tệp phụ và dữ liệu bịa", async () => {
  const lines = ["Hôm nay, ngày 12/03/2026", "Đơn giá: 12.000 đồng","Số: HD-1","Số: HD-2"];
  const a = visual(lines), b = visual(["Giá trị hợp đồng: 12.000 đồng"]);
  const originals = [...a.originals,{...b.originals[0],id:99}];
  const scans = [...a.scans,{...b.scans[0],page:2}];
  const report = comparePages(originals,scans,1,2,false);
  const result = await compareRegions(report,originals,scans,async group => JSON.stringify({
    pairs:group.map((r,i)=>({...pair,pair:i+1,fields:r.index === 0 ? [
      {field:"signedOn",value:"2026-03-12",quote:lines[0],confidence:99},
      {field:"amount",value:"12000",quote:lines[1],confidence:99},
      {field:"number",value:"HD-1",quote:lines[2],confidence:95},
      {field:"number",value:"HD-2",quote:lines[3],confidence:95},
      {field:"title",value:"Hợp đồng khác",quote:lines[3],confidence:99},
    ]:[{field:"amount",value:"12000",quote:"Giá trị hợp đồng: 12.000 đồng",confidence:99}]}))
  }),undefined,{ten_cong_ty:"Công ty mẫu",ma_so_thue:null});
  assert.equal(result.suggestions,undefined);
  assert.equal(result.hasDifferences,false);
});

test("So ảnh lưu riêng độ tin cậy thấp hơn giữa đọc và so sánh, phân biệt dấu thật và nghi đọc sai", async () => {
  const { originals, scans, report } = visual(["Bà Mình"], ["Bà Minh"]);
  const issue = {kind:"change", evidence:"clear", before:"Mình", after:"Minh", title:"Họ tên", clause:"Điều 1", changeConfidence:100};
  const run = (fields: object) => compareRegions(report, originals, scans, async () =>
    JSON.stringify({pairs:[{...pair, issues:[{...issue,...fields}]}]}));
  const confirmed = ContractComparisonSchema.parse(await run({}));
  assert.equal(confirmed.hasDifferences, true);
  assert.equal(confirmed.pages[0].issues.at(-1)?.confidence, 98);
  const unclear = await run({changeConfidence:79});
  assert.equal(unclear.hasDifferences, false);
  assert.equal(unclear.pages[0].issues.at(-1)?.confidence, 79);
  assert.equal(unclear.pages[0].issues.at(-1)?.evidence, "accent");
  assert.equal((await run({evidence:"accent"})).hasDifferences, false);
  await assert.rejects(run({evidence:"unsupported"}));
  await assert.rejects(run({changeConfidence:101}));
});
