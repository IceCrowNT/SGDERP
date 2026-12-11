import { readFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { XMLSerializer, type Element } from "@xmldom/xmldom";
import { readWordPart, templateQrDrawing } from "./workflow-output-footer";
import { workflowSignerPath } from "./workflow-signatures";
import { vietnameseDongWords } from "./vietnamese-money";
import { editablePayment, usesFinanceDirector, type PaymentRequestDetail } from "./payment-request";

const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const serializer = new XMLSerializer();
const money = (n: number) => n.toLocaleString("vi-VN");
const date = (value: string) =>
  value
    ? new Intl.DateTimeFormat("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(new Date(value))
    : "";
type Fields = Record<string, string>;
export async function renderPaymentWord(
  r: PaymentRequestDetail,
  origin: string,
) {
  const method = r.method === "CHUYEN_KHOAN" ? "chuyen-khoan" : "tien-mat";
  const zip = await JSZip.loadAsync(
    await readFile(
      path.join(process.cwd(), "src/lib/templates", `Mau-DNTT-${method}${usesFinanceDirector(r) ? "" : "-5-buoc"}.docx`),
    ),
  );
  const total = r.lines.reduce((n, line) => n + line.amount, 0);
  const fields: Fields = {
    ngay_lap:
      "Ngày " +
      r.requestedDate.slice(8, 10) +
      " tháng " +
      r.requestedDate.slice(5, 7) +
      " năm " +
      r.requestedDate.slice(0, 4),
    ma_de_nghi: r.code,
    nguoi_de_nghi: r.authorName,
    phong_ban: r.departmentName,
    thu_huong: r.beneficiary,
    so_tai_khoan: r.bankAccount,
    ngan_hang: r.bankName,
    nghiep_vu: r.sop?.name ?? "—",
    tien_de_nghi: money(r.total) + " đồng",
    tien_bang_chu: vietnameseDongWords(r.total),
    noi_dung: r.description,
    ma_de_xuat: r.proposal?.ma ?? "",
    qr_de_xuat: r.proposal
      ? new URL("/workflows/" + r.proposal.id, origin).href
      : "",
    ma_hop_dong: "",
    qr_hop_dong: "",
    qr_de_nghi: new URL("/accounting/requests/" + r.id, origin).href,
    tong_bang_ke: money(total),
    doi_chieu:
      total === r.total && r.total > 0
        ? "Khớp số tiền"
        : total === r.total
          ? "Chưa nhập số tiền"
          : "Chênh lệch " + money(total - r.total) + " đồng",
  };
  for (const [step, tag] of Object.entries({
    NGUOI_LAP: "nguoi_de_nghi",
    TRUONG_PHONG: "truong_phong",
    KE_TOAN: "ke_toan",
    KE_TOAN_TRUONG: "ke_toan_truong",
    GIAM_DOC_TAI_CHINH: "giam_doc_tai_chinh",
    GIAM_DOC: "giam_doc",
  })) {
    const d = editablePayment(r.status)
      ? undefined
      : r.decisions?.find(
          (d) =>
            d.step === step &&
            d.round === r.submissionCount &&
            d.decision !== "RETURN",
        );
    fields["ky_" + tag + "_ten"] = d?.name ?? "";
    fields["ky_" + tag + "_ngay"] = d ? date(d.at) : "";
    fields["ky_" + tag + "_qr"] = d?.employeeId
      ? new URL(workflowSignerPath(d.employeeId), origin).href
      : "";
  }
  const groups: Record<string, Fields[]> = {
    bang_ke: r.lines.map((l, i) => ({
      stt: String(i + 1),
      hang_muc: l.description,
      so_hoa_don: l.documentNumber,
      ngay_chung_tu: date(l.documentDate),
      so_luong: l.quantity ?? "",
      don_gia: l.unitPrice ?? "",
      thanh_tien: money(l.amount),
    })),
    tep_dinh_kem: r.files.map((f) => ({ ten_tep: f.name })),
  };
  for (const part of ["word/document.xml", "word/footer1.xml"]) {
    const doc = await readWordPart(zip, part);
    let shapeId = 100;
    async function fill(parent: Element, values: Fields) {
      for (const node of Array.from(parent.childNodes)) {
        if (node.nodeType !== 1) continue;
        const e = node as Element;
        if (e.namespaceURI !== ns || e.localName !== "sdt") {
          await fill(e, values);
          continue;
        }
        const key =
          e.getElementsByTagNameNS(ns, "tag")[0]?.getAttributeNS(ns, "val") ??
          "";
        const content = e.getElementsByTagNameNS(ns, "sdtContent")[0];
        if (key in groups) {
          const proto = content.getElementsByTagNameNS(ns, "sdtContent")[0]
            .firstChild!;
          for (const item of groups[key]) {
            const row = proto.cloneNode(true) as Element;
            parent.insertBefore(row, e);
            await fill(row, item);
          }
          if (!groups[key].length && key === "tep_dinh_kem")
            parent.insertBefore(doc.createElementNS(ns, "w:p"), e);
        } else {
          if (!(key in values))
            throw Error("Trường Word chưa được ánh xạ: " + key);
          const run = content.getElementsByTagNameNS(ns, "r")[0];
          const t = run.getElementsByTagNameNS(ns, "t")[0];
          const value = values[key];
          if ((key.startsWith("qr_") || key.endsWith("_qr")) && value) {
            run.replaceChild(
              doc.importNode(
                await templateQrDrawing(
                  zip,
                  part,
                  value,
                  key,
                  ++shapeId,
                  key === "qr_de_nghi" ? 17 : 16,
                ),
                true,
              ),
              t,
            );
          } else
            t.textContent = value.replace(
              /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,
              "",
            );
          parent.insertBefore(run, e);
        }
        parent.removeChild(e);
      }
    }
    await fill(doc.documentElement!, fields);
    zip.file(part, serializer.serializeToString(doc));
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
