import assert from "node:assert/strict";
import test from "node:test";
import { inflateSync } from "node:zlib";
import JSZip from "jszip";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { checkContractPreview, inspectWordLayout } from "../../src/lib/contract-preview-layout";
import { parseWordXml, wordNamespaces } from "../../src/lib/shared/word-qr";

async function layout(display = "firstPage", count = 1, headerArt = false) {
  const zip = new JSZip();
  if (headerArt) zip.file("word/header1.xml", '<w:hdr xmlns:w="' + wordNamespaces.word + '"><w:pict/></w:hdr>');
  const sides = ["top", "right", "bottom", "left"].map(side => {
    const style = side === "top" || side === "left" ? "thinThickSmallGap" : "thickThinSmallGap";
    return '<w:' + side + ' w:val="' + style + '" w:sz="24"/>';
  }).join("");
  const borders = display ? '<w:pgBorders w:display="' + display + '">' + sides + '</w:pgBorders>' : "";
  const sections = ("<w:sectPr>" + borders + "</w:sectPr>").repeat(count);
  return inspectWordLayout(parseWordXml('<w:document xmlns:w="' + wordNamespaces.word +
    '"><w:body>' + sections + "</w:body></w:document>"), zip);
}

const edges = [
  [50,790,550,790], [52,787.375,548,787.375],
  [550,790,550,40], [547.375,788,547.375,42],
  [550,40,50,40], [548,42.625,52,42.625],
  [50,40,50,790], [52.625,42,52.625,788],
];
const strokes = edges.map(([x,y,u,v],i) => "q " + (i%2 ? "0.75" : "3") + " w 0 J 1 j\n" +
  x + " " + y + " m\n" + u + " " + v + " l S\nQ\n").join("");
const frame = "/Artifact BMC\n0 0 0 RG\n" + strokes + "EMC\n";
const other = "BT /F1 12 Tf 10 20 Td <303231> Tj ET\n10 10 m 520 10 l S\n";
const image = "q 270 0 0 130 150 420 cm\n/Im5 Do Q\n";

async function render(commands: string[], producer = "LibreOffice 26") {
  const doc = await PDFDocument.create();
  doc.setProducer(producer);
  for (const command of commands) {
    const page = doc.addPage([600,840]);
    page.node.set(PDFName.of("Contents"), doc.context.register(doc.context.flateStream(other + command)));
  }
  return Buffer.from(await doc.save({useObjectStreams:false}));
}

async function read(bytes: Buffer) {
  return (await PDFDocument.load(bytes)).getPages().map(page => {
    const s = page.node.Contents();
    assert.ok(s instanceof PDFRawStream);
    return inflateSync(s.contents).toString("latin1");
  });
}

const noAction = async () => { throw new Error("Không được gọi nhánh này"); };

test("PDF hợp đồng giữ khung trang đầu, chỉ thay tám toán tử đồ họa trên từng trang sau", async () => {
  const src = await render([frame,frame,frame]);
  let checks = 0, requests = 0;
  const result = await checkContractPreview(await layout(),src,async () => { checks++; }, async () => {
    requests++; return "manual";
  });
  assert.equal(result.correctedPages,2);
  assert.equal(checks,1);
  assert.equal(requests,0);
  const fixed = other + frame.replaceAll(" l S\n", " l n\n");
  assert.deepEqual(await read(result.bytes), [other + frame,fixed,fixed]);
  assert.deepEqual(await read(src), Array(3).fill(other + frame));
});

test("Giữ nguyên bản đúng phạm vi và logo trong đầu trang, không gọi AI", async () => {
  for (const [spec, commands] of [
    [await layout(""), ["",""]], [await layout(), [frame]], [await layout(), [frame,""]],
    [await layout("allPages"), [frame,frame]], [await layout("",1,true),[image,image]],
  ] as const) {
    const src = await render([...commands]);
    const result = await checkContractPreview(spec,src,noAction,noAction);
    assert.equal(result.bytes,src);
    assert.equal(result.warning,undefined);
  }
});

test("Nguồn không có khung, có ảnh lặp lạ hoặc nhiều phần chỉ nhận khuyến nghị hình học",async () => {
  for (const [spec, command, type] of [
    [await layout(""),frame,"border"],[await layout(""),image,"image"],
    [await layout("firstPage",2),frame,"border"],
  ] as const) {
    let calls = 0;
    const src = await render([command,command]);
    const result = await checkContractPreview(spec,src,noAction,async evidence => {
      assert.deepEqual(evidence, { issue:type, expected:spec.expected, pages:2, frames:type === "border" ? 2 : 0,
        repeatedImage:type === "image" });
      calls++;
      return type;
    });
    assert.equal(calls,1);
    assert.equal(result.bytes,src);
    assert.equal(result.warning,type);
  }
});

test("Khung không đồng nhất, giả trong chữ, trong bảng hoặc sai bộ xuất đều giữ PDF và cảnh báo",async () => {
  const spec = await layout();
  for (const src of [
    await render([frame,frame,""]), await render([frame,frame.replace("550","549")]),
    await render([frame,frame+frame]), await render([frame,frame],"Other"),
    ...await Promise.all([frame.replaceAll("550","210"), frame.replace("/Artifact","/Table"),
      "BT ("+frame+") Tj ET"].map(cmd=>render([cmd,cmd]))),
  ]) {
    const result = await checkContractPreview(spec,src,async () => {},noAction);
    assert.equal(result.bytes,src);
    assert.equal(result.warning,"manual");
  }
});

test("Kiểm chứng cuối thất bại, lỗi XML hoặc AI không phản hồi không làm mất bản ban đầu",async () => {
  const src = await render([frame,frame]);
  const failed = await checkContractPreview(await layout(),src,noAction,noAction);
  assert.equal(failed.bytes,src);
  assert.equal(failed.warning,"verification");
  for (const spec of [undefined,await layout(""),await layout("firstPage",2)]) {
    const result = await checkContractPreview(spec,src,noAction,noAction);
    assert.equal(result.bytes,src);
    assert.equal(result.warning,"manual");
  }
});
