"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FilePenLine, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { contractOfficeStatus, discardContractOffice, openContractOffice } from "@/actions/contract-files";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { loadOfficeScript, type Editor } from "@/lib/office-client";

type Props = { contractId: number; fileId: number; revision: number };
type Session = Extract<Awaited<ReturnType<typeof openContractOffice>>, { success: true }>;

export function ContractOffice({ contractId, fileId, revision }: Props) {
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
    } catch { toast.error("Không thể mở Word. Kiểm tra kết nối rồi thử lại."); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (!session || saving) return;
    let active = true;
    let editor: Editor | undefined;
    const timeout = setTimeout(() => {
      if (active) setProblem("Word chưa phản hồi. Kiểm tra kết nối tới dịch vụ ONLYOFFICE.");
    }, 60000);
    void loadOfficeScript(session.script).then(() => {
      if (!active || !host.current) return;
      if (!window.DocsAPI) throw Error();
      // ONLYOFFICE thay nút gắn bằng iframe. Để React chỉ quản lý phần tử bao ngoài.
      const target = document.createElement("div");
      target.id = mount;
      host.current.replaceChildren(target);
      editor = new window.DocsAPI.DocEditor(mount, { ...session.config, events: {
        onDocumentReady() { if (active) { clearTimeout(timeout); setReady(true); setProblem(""); } },
        onError() {
          if (active) { clearTimeout(timeout); setProblem("Word gặp lỗi. Nếu còn xem được, hãy tải bản vừa sửa về trước khi đóng."); }
        },
      } });
    }).catch(() => {
      if (active) { clearTimeout(timeout); setProblem("Không kết nối được ONLYOFFICE. Hãy kiểm tra dịch vụ Word."); }
    });
    return () => { active = false; clearTimeout(timeout); editor?.destroyEditor(); };
  }, [mount, session, saving]);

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
          toast.success(result.state === "saved" ? "Đã lưu Word và cập nhật bản xem PDF." : "Đã đóng Word. Tệp trên ERP giữ nguyên.");
          router.refresh();
          return;
        }
      } catch { if (!active) return; }
      if (attempt === 10) setProblem("ERP chưa nhận xác nhận. Hãy đóng các thẻ Word còn mở hoặc mở lại để kiểm tra.");
      if (attempt < 60) timer = setTimeout(() => void poll(attempt + 1), 1800);
    }
    timer = setTimeout(() => void poll(1), 900);
    return () => { active = false; clearTimeout(timer); };
  }, [contractId, fileId, router, saving, session]);

  function close() {
    if (busy) return;
    // Có thể quay lại xem hồ sơ trong lúc Office tạo bản lưu. Tiếp tục
    // kiểm tra để bản xem PDF cập nhật ngay khi máy chủ nhận được tệp.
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
    <Button type="button" variant="outline" tone="info" size="sm" className="min-h-10" disabled={busy}
      onClick={session && saving ? () => setMinimized(false) : open}>
      {busy || (session && saving && !problem) ? <Loader2 className="animate-spin" /> : <FilePenLine />}
      {session && saving ? (problem ? "Kiểm tra bản lưu" : "Đang chờ Word") : "Sửa Word"}
    </Button>
    <Dialog open={!!session && !minimized} onOpenChange={value => { if (!value) close(); }}>
      <DialogContent showCloseButton={false} className={saving ? "max-h-[90dvh] overflow-y-auto" :
        "flex h-[96dvh] max-w-[98vw] flex-col gap-2 p-3 sm:max-w-[98vw]"}
        onInteractOutside={e => e.preventDefault()}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <DialogTitle>{saving ? "Đang chờ bản Word" : "Chỉnh sửa văn bản hợp đồng"}</DialogTitle>
          {!saving && <Button type="button" className="min-h-10" onClick={close}>Đóng và cập nhật</Button>}
        </div>
        <DialogDescription>{saving
          ? "ONLYOFFICE gửi tệp sau khi đóng cửa sổ sửa cuối cùng. Đợi ERP cập nhật bản xem PDF rồi hãy trình."
          : "Thay đổi được lưu tự động trong Word. Đóng trình soạn thảo để cập nhật bản nháp trong ERP."}</DialogDescription>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        {!ready && !problem && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> {saving ? "Đang kiểm tra bản lưu…" : "Đang mở Word…"}
        </p>}
        {!saving && <div ref={host} className="min-h-0 flex-1 overflow-hidden rounded-lg border" />}
        {saving && <>
          {confirm && <p role="alert" className="text-sm">Thay đổi chưa gửi về ERP sẽ bị bỏ, kể cả từ các cửa sổ đang mở. Anh/chị muốn giữ nguyên bản đã có trên ERP?</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {confirm ? <>
              <Button type="button" variant="outline" disabled={busy} className="min-h-10" onClick={() => setConfirm(false)}>Tiếp tục chờ</Button>
              <Button type="button" variant="destructive" disabled={busy} className="min-h-10" onClick={discard}>Bỏ thay đổi</Button>
            </> : <>
              {problem && <>
                <Button type="button" variant="outline" disabled={busy} className="min-h-10" onClick={open}>Mở lại Word</Button>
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
