"use client";
import { useState } from "react";
import { z } from "zod";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { confirmAiAssetChange } from "@/actions/ai-assets-confirm";
import type { ExtensionPanelProps } from "@/lib/ai-extension";
import { BUILDING_ROOMS } from "@/lib/office-3d/building-layout";
import { bulkRowSchema, changeSchema, spatialPoint } from "@/lib/ai-asset-preview";

export default function AiAssetExtension({
  card,
  requestId,
  conversationId,
  disabled,
  result,
  onBusy,
  onConfirmed,
}: ExtensionPanelProps) {
  const { data } = card,
    bulk = data.action === "bulk";
  const rows = bulk ? z.array(bulkRowSchema).parse(data.rows) : [];
  const [ids, setIds] = useState(() => rows.map((row) => row.id));
  const [saved, setSaved] = useState(result),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const room = BUILDING_ROOMS.find((r) => r.key === data.roomKey);
  const points = room && data.action === "placement" ? z.array(spatialPoint).parse(data.points) : [];
  const footprint = room && data.action === "placement" ? spatialPoint.parse(data.footprint) : null;
  const diffs = bulk ? [] : z.array(changeSchema).parse(data.diffs);
  const receipt = saved ?? result;
  async function confirm() {
    if (busy || disabled || receipt) return;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      const r = await confirmAiAssetChange({ requestId, conversationId, ...(bulk && { ids }) });
      if (r.success) {
        setSaved(r.result);
        onConfirmed?.(r.result);
      } else setError(r.message);
    } catch {
      setError("Mất kết nối. Mở lại đề xuất để kiểm tra kết quả.");
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  return (
    <div className="space-y-4 p-4">
      {room && (
        <Link
          className="text-sm font-medium text-primary underline"
          href={`/office-3d?mode=room&room=${encodeURIComponent(room.key)}`}
          target="_blank"
          rel="noreferrer"
        >
          Xem phòng trên bản đồ 3D
        </Link>
      )}
      {room && footprint && (
        <figure className="rounded-lg border p-2">
          <svg
            viewBox={`${-room.width / 2 - 0.5} ${-room.depth / 2 - 0.5} ${room.width + 1} ${room.depth + 1}`}
            role="img"
            aria-label="Vị trí dự kiến trong phòng"
            className="mx-auto max-h-60 w-full"
          >
            <polygon
              points={room.outline.map((p) => p.join(",")).join(" ")}
              className="fill-muted stroke-muted-foreground"
              strokeWidth=".06"
            />
            {[...points, footprint].map((p, i) => (
              <rect
                key={i}
                x={p.x - p.width / 2}
                y={p.z - p.depth / 2}
                width={p.width}
                height={p.depth}
                transform={`rotate(${p.angle} ${p.x} ${p.z})`}
                className={i === points.length ? "fill-primary" : "fill-muted-foreground/50"}
              />
            ))}
          </svg>
          <figcaption className="text-sm">Vật thể đề xuất được tô màu nổi.</figcaption>
        </figure>
      )}
      {bulk && <p className="text-sm">{receipt ? receipt.message : `Đã chọn ${ids.length}/${rows.length} tài sản`}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              {bulk && <th className="p-2">Tài sản</th>}
              <th className="p-2">Trường</th>
              <th className="p-2">Hiện tại</th>
              <th className="p-2">Đề xuất</th>
            </tr>
          </thead>
          <tbody>
            {(bulk ? rows : [{ id: 0, name: "", changes: diffs }]).flatMap((row) =>
              row.changes.map((d, i) => (
                <tr key={row.id + "-" + d.field} className="border-b align-top">
                  {bulk && i === 0 && (
                    <td rowSpan={row.changes.length} className="p-2">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={(receipt?.selectedIds ?? ids).includes(row.id)}
                          disabled={busy || disabled || !!receipt}
                          onChange={(e) =>
                            setIds((old) => (e.target.checked ? [...old, row.id] : old.filter((id) => id !== row.id)))
                          }
                        />
                        {row.name}
                      </label>
                    </td>
                  )}
                  <td className="p-2">{d.field}</td>
                  <td className="p-2">{d.before}</td>
                  <td className="p-2 font-medium">{d.after}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {receipt ? (
        !bulk && <p role="status">{receipt.message}</p>
      ) : (
        <Button
          variant={data.action === "deleteLocation" ? "destructive" : "default"}
          disabled={busy || disabled || (bulk && !ids.length)}
          onClick={confirm}
        >
          {busy ? "Đang lưu…" : data.action === "deleteLocation" ? "Xác nhận xóa vị trí" : "Xác nhận thay đổi"}
        </Button>
      )}
    </div>
  );
}
