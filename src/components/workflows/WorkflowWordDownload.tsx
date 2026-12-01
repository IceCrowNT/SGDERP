"use client";

import { useState, type MouseEvent } from "react";
import { Download, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function WorkflowWordDownload({ href, fileName, label }: { href: string; fileName: string; label: string }) {
  const [pending, setPending] = useState(false);

  async function download(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (pending) return;
    setPending(true);
    try {
      const response = await fetch(href, { cache: "no-store" });
      if (!response.ok) {
        const error = response.headers.get("content-type")?.startsWith("text/plain") && await response.text();
        toast.error(error || "Chưa tải được tệp Word. Hãy thử lại.");
        return;
      }
      if (!response.headers.get("content-disposition")?.startsWith("attachment")) {
        toast.error("Phiên đăng nhập có thể đã hết hạn. Hãy tải lại trang và thử lại.");
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error("Chưa tải được tệp Word. Kiểm tra kết nối và thử lại.");
    } finally {
      setPending(false);
    }
  }

  return <Button asChild variant="outline" className="min-h-10 w-fit">
    <a href={href} onClick={download} aria-disabled={pending} aria-busy={pending}>
      {pending ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Download aria-hidden="true" />}
      {pending ? "Đang tải…" : label}
    </a>
  </Button>;
}
