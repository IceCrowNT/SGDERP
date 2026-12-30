"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FilePenLine, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { contractOfficeStatus, discardContractOffice, openContractOffice } from "@/actions/contract-files";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { loadOfficeScript, type Editor } from "@/lib/office-client";

type Props = { contractId: number; fileId: number; revision: number; mime: string; disabled: boolean; onSaved: () => void };
type Session = Extract<Awaited<ReturnType<typeof openContractOffice>>, { success: true }>;

export function ContractOffice({ contractId, fileId, revision, mime, disabled, onSaved }: Props) {
  const router = useRouter();
  const mount = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const host = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState("");
  const [confirm, setConfirm] = useState(false);
  const isPdf = mime === "application/pdf";
  const format = isPdf ? "PDF" : "Word";

  async function open() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await openContractOffice({ contractId, fileId, revision, mobile: window.matchMedia("(max-width: 767px)").matches });
      if (!result.success) { toast.error(result.error); return; }
      setSession(result);
      setMinimized(false);
      setProblem("");
      setConfirm(false);
      setReady(false);
      setSaving(false);
    } catch { toast.error(`Không thể mở ${format}. Kiểm tra kết nối rồi thử lại.`); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (!session || saving) return;
    let active = true;
    let editor: Editor | undefined;
    let documentLoaded = false;
    let toolsLoaded = false;
    let toolsTimeout: ReturnType<typeof setTimeout> | undefined;
    function enableEditing() {
      if (!active || !documentLoaded) return;
      clearTimeout(toolsTimeout);
      setReady(true);
    }
    const timeout = setTimeout(() => {
      if (active) setProblem("ONLYOFFICE chưa phản hồi. Kiểm tra kết nối rồi thử lại.");
    }, 60000);
    void loadOfficeScript(session.script).then(() => {
      if (!active || !host.current) return;
      if (!window.DocsAPI) throw Error();
      // ONLYOFFICE thay nút gắn bằng iframe. Để React chỉ quản lý phần tử bao ngoài.
      const target = document.createElement("div");
      target.id = mount;
      host.current.replaceChildren(target);
      editor = new window.DocsAPI.DocEditor(mount, { ...session.config, events: {
        onDocumentReady() {
          if (!active) return;
          clearTimeout(timeout);
          setProblem("");
          documentLoaded = true;
          // PDF có thể hiện Edit PDF trước khi tải xong công cụ. Nếu máy chủ
          // tắt plugin, không giữ người dùng chờ sự kiện onPluginsReady mãi.
          if (!isPdf || toolsLoaded) enableEditing();
          else toolsTimeout = setTimeout(enableEditing, 2500);
        },
        onPluginsReady() { toolsLoaded = true; enableEditing(); },
        onError() {
          if (!active) return;
          clearTimeout(timeout);
          clearTimeout(toolsTimeout);
          setProblem("ONLYOFFICE gặp lỗi. Nếu còn xem được, hãy tải bản vừa sửa về trước khi đóng.");
        },
      } });
    }).catch(() => {
      if (active) { clearTimeout(timeout); setProblem("Không kết nối được ONLYOFFICE. Hãy kiểm tra dịch vụ soạn thảo."); }
    });
    return () => { active = false; clearTimeout(timeout); clearTimeout(toolsTimeout); editor?.destroyEditor(); };
  }, [mount, session, saving, isPdf]);

  useEffect(() => {
    if (!session || !saving) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = { contractId, fileId, lease: session.lease };
    async function poll(attempt: number) {
      try {
        const result = await contractOfficeStatus(check);
        if (!active) return;
        if (!result.success) { setProblem(result.error); return; }
        if (result.state !== "pending") {
          setSession(null);
          if (result.state === "saved") onSaved();
          toast.success(result.state === "closed" ? "Đã đóng trình soạn thảo. Tệp trên ERP giữ nguyên."
            : result.sameAsBaseline ? "Tệp trùng với bản đi thương thảo. Đã giữ nguyên bản chốt."
            : isPdf ? "Đã lưu nháp PDF. Hãy kiểm tra nội dung và bố cục trước khi trình."
            : "Đã lưu bản nháp Word sau thương thảo.");
          router.refresh();
          return;
        }
      } catch { if (!active) return; }
      if (attempt === 30) setProblem("ERP vẫn đang chờ bản lưu. Hãy kiểm tra các thẻ ONLYOFFICE còn mở.");
      if (attempt < 120) timer = setTimeout(() => void poll(attempt + 1), 1800);
    }
    timer = setTimeout(() => void poll(1), 900);
    return () => { active = false; clearTimeout(timer); };
  }, [contractId, fileId, isPdf, onSaved, router, saving, session]);

  function close() {
    if (busy) return;
    // Có thể quay lại xem hồ sơ trong lúc Office tạo bản lưu. Tiếp tục
    // kiểm tra đến khi máy chủ nhận tệp.
    if (saving) {
      if (problem) { setSession(null); router.refresh(); }
      else setMinimized(true);
      return;
    }
    setReady(false);
    setSaving(true);
  }

  async function discard() {
    if (!session || busy) return;
    setBusy(true);
    try {
      const result = await discardContractOffice({ contractId, fileId, lease: session.lease, confirm: true });
      if (!result.success) { setProblem(result.error); return; }
      setSession(null);
      toast.info("Đã giữ nguyên tệp trên ERP.");
      router.refresh();
    } catch { setProblem("Không kết nối được ERP. Thử lại sau."); }
    finally { setBusy(false); }
  }

  return <>
    <Button type="button" variant="outline" tone="info" className="min-h-10" disabled={busy || disabled}
      onClick={session && saving ? () => setMinimized(false) : open}>
      {busy || (session && saving && !problem) ? <Loader2 className="animate-spin" aria-hidden /> : <FilePenLine aria-hidden />}
      {session && saving ? (problem ? "Kiểm tra bản lưu" : `Đang chờ ${format}`) : `Sửa ${format}`}
    </Button>
    <Dialog open={!!session && !minimized} onOpenChange={value => { if (!value) close(); }}>
      <DialogContent showCloseButton={false} className={saving ? "max-h-[90dvh] overflow-y-auto" :
        "flex h-[96dvh] max-w-[98vw] flex-col gap-2 p-3 sm:max-w-[98vw]"}
        onInteractOutside={e => e.preventDefault()}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <DialogTitle>{saving ? `Đang chờ bản ${format}` : `Chỉnh sửa bản nháp ${format}`}</DialogTitle>
          {!saving && <Button tone="info" type="button" className="min-h-10" onClick={close}>Đóng và cập nhật</Button>}
        </div>
        <DialogDescription>{saving
          ? "ERP sẽ cập nhật bản nháp khi nhận được tệp. Bạn có thể trở về hồ sơ trong lúc chờ."
          : isPdf ? "Chọn Edit PDF → Edit Text, rồi chọn vùng chữ cần sửa. Nếu bản quét không có chữ để sửa, hãy dùng Thay tệp."
          : "Thay đổi được lưu tự động trong Word. Đóng trình soạn thảo để cập nhật bản nháp trong ERP."}</DialogDescription>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        {!ready && !problem && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> {saving ? "Đang kiểm tra bản lưu…" : `Đang mở ${format}…`}
        </p>}
        {!saving && <div ref={host} inert={isPdf && !ready && !problem} aria-busy={!ready && !problem}
          className="min-h-0 flex-1 overflow-hidden rounded-lg border aria-busy:opacity-50" />}
        {saving && <>
          {confirm && <p role="alert" className="text-sm">Thay đổi chưa gửi về ERP sẽ bị bỏ, kể cả từ các cửa sổ đang mở. Anh/chị muốn giữ nguyên bản đã có trên ERP?</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {confirm ? <>
              <Button type="button" variant="outline" disabled={busy} className="min-h-10" onClick={() => setConfirm(false)}>Tiếp tục chờ</Button>
              <Button type="button" variant="destructive" disabled={busy} className="min-h-10" onClick={discard}>Bỏ thay đổi</Button>
            </> : <>
              {problem && <>
                <Button type="button" variant="outline" disabled={busy} className="min-h-10" onClick={open}>Mở lại {format}</Button>
                <Button type="button" variant="outline" tone="danger" disabled={busy} className="min-h-10" onClick={() => setConfirm(true)}>Giữ tệp cũ</Button>
              </>}
              <Button type="button" variant="outline" disabled={busy} className="min-h-10" onClick={close}>Về hồ sơ</Button>
            </>}
          </div>
        </>}
      </DialogContent>
    </Dialog>
  </>;
}
