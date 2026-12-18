"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { WorkflowSignatureSlot } from "@/lib/workflow-signatures";
import { employeeProfilePath } from "@/lib/employee-link";

function SignedBy({ signature }: { signature: NonNullable<WorkflowSignatureSlot["signature"]> }) {
  const { employeeId, name, time } = signature;
  const path = employeeProfilePath(employeeId);
  const [png, setPng] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const url = new URL(path, window.location.origin).href;
    import("qrcode").then(qr => qr.toDataURL(url, { margin: 4, scale: 6, errorCorrectionLevel: "M" }))
      .then(image => { if (active) setPng(image); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [path]);
  return <div className="flex flex-col items-start gap-1">
    {png && <Image src={png} unoptimized width={112} height={112} alt={`QR nhân sự của ${name}`} />}
    {failed && <span className="text-xs text-muted-foreground">Không tải được ảnh QR.</span>}
    <Link href={path} className="break-words text-sm font-medium underline underline-offset-2">{name}</Link>
    <time dateTime={time} className="text-xs text-muted-foreground">{new Date(time).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time>
  </div>;
}

export function WorkflowSignatures({ slots }: { slots: WorkflowSignatureSlot[] }) {
  if (!slots.length) return null;
  const signed = slots.filter(slot => slot.signature).length;
  return <section aria-label="Chữ ký xác nhận" className="min-w-0 space-y-3 rounded-xl border bg-card p-4 sm:p-5">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="font-semibold">Chữ ký xác nhận</h2>
      <span className="text-sm text-muted-foreground">Đã ký {signed}/{slots.length}</span>
    </div>
    <ul className="grid gap-2 sm:grid-cols-2">
      {slots.map(slot => <li key={slot.nodeId} className="min-w-0 space-y-2 rounded-md border p-3">
        <h3 className="break-words text-sm font-semibold">{slot.label}</h3>
        {slot.signature
          ? <SignedBy key={slot.signature.employeeId} signature={slot.signature} />
          : <span className="text-sm text-muted-foreground">Chưa ký</span>}
      </li>)}
    </ul>
  </section>;
}
