"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { paymentPriorities, editablePayment, type PaymentRequestDetail, type PaymentRequestFile } from "@/lib/payment-request";
import { vietnameseDongWords } from "@/lib/vietnamese-money";
import { workflowSignerPath } from "@/lib/workflow-signatures";
import { formatRequestDate, formatRequestMoney } from "./PaymentRequestLayout";
import { Button } from "@/components/ui/button";

function Qr({ path, label }: { path: string; label: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let active = true;
    import("qrcode").then(qr => qr.toDataURL(new URL(path, window.location.origin).href))
      .then(url => { if (active) setSrc(url); }).catch(() => {});
    return () => { active = false; };
  }, [path]);
  return <a href={path} aria-label={label} className="inline-block">
    {src ? <Image alt={label} src={src} width={56} height={56} unoptimized /> : label}
  </a>;
}

const signatureTitles = [["NGUOI_LAP", "Người đề nghị"], ["TRUONG_PHONG", "Trưởng phòng ban"],
  ["KE_TOAN", "Kế toán"], ["KE_TOAN_TRUONG", "Kế toán trưởng"], ["GIAM_DOC", "Giám đốc"]] as const;

export function PaymentSlipPreview({ detail: r }: { detail: PaymentRequestDetail }) {
  return <article aria-label="Phiếu đề nghị thanh toán" className="space-y-4 rounded-lg border bg-white p-4 text-[15px] leading-snug text-slate-950 sm:p-7 [font-family:'Times_New_Roman',serif]">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-center gap-2 font-bold text-red-800"><Image src="/logo.png" alt="" width={46} height={32} className="h-auto w-[46px]" /> SAO ĐỎ GROUP</div>
      <div className="text-center text-sm"><b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><br/>Độc lập - Tự do - Hạnh phúc<br/><i>Ngày {formatRequestDate(r.requestedDate)}</i></div>
    </header>
    <div className="text-center"><h2 className="text-xl font-bold">PHIẾU ĐỀ NGHỊ THANH TOÁN</h2><p>{r.code}</p></div>
    <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
      <p>Người đề nghị: <b>{r.authorName}</b></p><p>Phòng ban: {r.departmentName}</p>
      <p>Bên thụ hưởng: {r.beneficiary}</p><p>Hình thức: {r.method === "CHUYEN_KHOAN" ? "Chuyển khoản" : "Tiền mặt"}</p>
      {r.method === "CHUYEN_KHOAN" && <><p>Số tài khoản: {r.bankAccount}</p><p>Ngân hàng: {r.bankName}</p></>}
      <p>Độ ưu tiên: {paymentPriorities[r.priority].label}</p>
      {r.project && <p>Dự án: {r.project}</p>}{r.dueDate && <p>Hạn thanh toán: {formatRequestDate(r.dueDate)}</p>}
    </div>
    <div className="space-y-1">{r.sop && <p>Nghiệp vụ: {r.sop.code} · {r.sop.name}</p>}
      <p><b>Số tiền đề nghị: {formatRequestMoney(r.total)}</b></p><p>Bằng chữ: {vietnameseDongWords(r.total)}</p>
      {r.description && <p className="whitespace-pre-line">Nội dung: {r.description}</p>}
      {r.proposal && <p className="flex items-center gap-2">Phiếu đề xuất: {r.proposal.ma}<Qr path={"/workflows/" + r.proposal.id} label={"QR " + r.proposal.ma}/></p>}
    </div>
    <div className="overflow-x-auto"><table className="w-full border-collapse text-left text-sm [&_td]:border [&_th]:border [&_td]:p-1.5 [&_th]:p-1.5">
      <caption className="mb-1 text-left font-bold">Bảng kê hạng mục</caption>
      <thead><tr>{["STT","Hạng mục","Số chứng từ","Ngày","SL","Đơn giá","Thành tiền"].map(label => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{r.lines.map((line,i) => <tr key={i}><td>{i+1}</td><td className="whitespace-pre-line">{line.description}</td>
        <td>{line.documentNumber}</td><td>{line.documentDate && formatRequestDate(line.documentDate)}</td><td>{line.quantity}</td><td>{line.unitPrice}</td><td className="text-right">{formatRequestMoney(line.amount)}</td></tr>)}</tbody>
      <tfoot><tr><th colSpan={6}>Tổng bảng kê</th><td className="text-right font-bold">{formatRequestMoney(r.lines.reduce((sum,line)=>sum+line.amount,0))}</td></tr></tfoot>
    </table></div>
    <div className="overflow-x-auto"><div className="grid min-w-[30rem] grid-cols-5 divide-x border text-center text-sm">{signatureTitles.map(([step,title]) => {
      const signed = !editablePayment(r.status) && r.decisions?.find(d => d.step === step && d.round === r.submissionCount && d.decision !== "RETURN");
      return <div key={step} className="space-y-1 p-1.5"><b className="block">{title}</b>
        {signed && <>{signed.employeeId && <Qr path={workflowSignerPath(signed.employeeId)} label={"QR " + signed.name}/>}<p>{signed.name}</p><p>{formatRequestDate(signed.at)}</p></>}
      </div>;
    })}</div></div>
    <Qr path={"/accounting/requests/" + r.id} label={"QR hồ sơ " + r.code}/>
  </article>;
}

function useNearViewport(once = false) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      setNear(entry.isIntersecting);
      if (once && entry.isIntersecting) observer.disconnect();
    }, { rootMargin: "500px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [once]);
  return { ref, near };
}

function EvidencePage({ pdf, number }: { pdf: PDFDocumentProxy; number: number }) {
  const { ref, near } = useNearViewport();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState("210 / 297");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const element = canvas.current;
    if (!near || !element) return;
    let active = true;
    let render: RenderTask | undefined;
    pdf.getPage(number).then(async page => {
      if (!active) return;
      const view = page.getViewport({ scale: 1 });
      setRatio(view.width + " / " + view.height);
      const scale = Math.min(2000 / Math.max(view.width, view.height), (ref.current!.clientWidth * devicePixelRatio) / view.width);
      const viewport = page.getViewport({ scale });
      element.width = Math.ceil(viewport.width);
      element.height = Math.ceil(viewport.height);
      render = page.render({ canvas: element, viewport });
      await render.promise;
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; render?.cancel(); };
  }, [near, number, pdf, ref]);
  return <div ref={ref} style={{ aspectRatio: ratio }} className="relative mx-auto w-full max-w-[55rem] border bg-white">
    {near && <canvas ref={canvas} aria-label={"Trang " + number} className="block size-full"/>}
    {failed && <p role="alert" className="absolute top-2 bg-background p-2">Không đọc được trang {number}.</p>}
  </div>;
}

function PdfEvidence({ url }: { url: string }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let task: ReturnType<typeof import("pdfjs-dist").getDocument> | undefined;
    import("pdfjs-dist").then(async lib => {
      if (!active) return;
      const assets = "/api/accounting/pdf-viewer/";
      lib.GlobalWorkerOptions.workerSrc = assets + "build/pdf.worker.min.mjs?v=" + lib.version;
      task = lib.getDocument({ url, cMapUrl: assets + "cmaps/", cMapPacked: true, standardFontDataUrl: assets + "standard_fonts/",
        wasmUrl: assets + "wasm/", iccUrl: assets + "iccs/" });
      const doc = await task.promise;
      if (active) setPdf(doc);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; void task?.destroy(); };
  }, [url, attempt]);
  if (error) return <div role="alert">Chưa đọc được chứng từ. <Button variant="link" onClick={() => {setError(false); setAttempt(n=>n+1);}}>Thử lại</Button></div>;
  return pdf ? Array.from({ length: pdf.numPages }, (_,i) => <EvidencePage key={i} pdf={pdf} number={i+1}/>) : <p role="status">Đang mở chứng từ…</p>;
}

export function PaymentEvidence({ requestId, file }: { requestId: number; file: PaymentRequestFile }) {
  const { ref, near: opened } = useNearViewport(true);
  const [failed, setFailed] = useState(false);
  const url = `/api/accounting/requests/${requestId}/attachments/${file.id}`;
  return <section aria-label={file.name} className="space-y-2 rounded-lg border bg-card p-3">
    <h2 className="break-words text-sm font-semibold">{file.name}</h2>
    <div ref={ref} className="min-h-32 space-y-2">{opened && (file.mime.startsWith("image/")
      ? failed ? <p role="alert">Không mở được ảnh chứng từ.</p> : <Image src={url} alt={file.name} unoptimized width={1000} height={800} onError={()=>setFailed(true)} className="mx-auto h-auto max-w-full"/>
      : <PdfEvidence url={url}/>)}</div>
  </section>;
}
