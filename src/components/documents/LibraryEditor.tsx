"use client";
import { useEffect, useId, useState } from "react";
import { openLibraryOffice } from "@/actions/document-office";
import { loadOfficeScript, type Editor } from "@/lib/office-client";
import { Button } from "@/components/ui/button";

export function LibraryEditor({ id, revision, trash = false }: { id: number; revision?: number; trash?: boolean }) {
  const mount = useId().replace(/:/g, "");
  const [retry, setRetry] = useState(0);
  const [message, setMessage] = useState("Đang mở tài liệu…");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let editor: Editor | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function open() {
      try {
        const result = await openLibraryOffice(id, window.matchMedia("(max-width: 767px)").matches, revision, trash);
        if (!active) return;
        if (!result.success) { setError(result.message); return; }
        await loadOfficeScript(result.script);
        if (!active || !window.DocsAPI) return;
        timer = setTimeout(() => { if (active) setError("Trình soạn thảo chưa phản hồi. Hãy thử kết nối lại."); }, 60000);
        editor = new window.DocsAPI.DocEditor(mount, { ...result.config, events: {
          onDocumentReady: () => { if (active) { clearTimeout(timer); setError(""); setMessage(result.edit ?
            "Đang cộng tác · Bản tải xuống cập nhật khi người sửa cuối cùng đóng tài liệu." : "Chế độ chỉ xem"); } },
          onError: () => { if (active) { clearTimeout(timer); setError("Office gặp lỗi. Hãy kiểm tra kết nối trước khi đóng tài liệu."); } },
        } });
      } catch { if (active) setError("Chưa kết nối được trình soạn thảo Office."); }
    }
    void open();
    return () => { active = false; clearTimeout(timer); editor?.destroyEditor(); };
  }, [id, mount, retry, revision, trash]);
  return <div className="space-y-2">{error ? <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
    {error}<Button size="sm" variant="outline" onClick={() => { setError(""); setMessage("Đang mở tài liệu…"); setRetry(n => n+1); }}>Thử lại</Button></div>
    : <p role="status" className="text-sm text-muted-foreground">{message}</p>}
    <div className="h-[75dvh] min-h-80 overflow-hidden rounded-lg border"><div id={mount} /></div></div>;
}
