"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  FolderChoices,
  type FolderList,
} from "@/components/documents/MoveDocument";
import { folderDestinations } from "@/actions/documents";
import {
  confirmLibraryExtension,
  loadLibraryExtension,
} from "@/actions/ai-library-extension";
import type { ExtensionPanelProps } from "@/lib/ai-extension";
import { libraryLabels } from "@/lib/ai-library-extension";

type Info = Extract<
  Awaited<ReturnType<typeof loadLibraryExtension>>,
  { success: true }
>;
export default function AiLibraryExtension({
  card,
  conversationId,
  requestId,
  disabled,
  onBusy,
  onConfirmed,
  result,
}: ExtensionPanelProps) {
  const [info, setInfo] = useState<Info | null>(null),
    [name, setName] = useState(""),
    [area, setArea] = useState("");
  const [folder, setFolder] = useState<number | null>(null),
    [directory, setDirectory] = useState<{
      area: string;
      folder: number | null;
      list: FolderList;
    } | null>(null);
  const [notice, setNotice] = useState(""),
    [done, setDone] = useState(result),
    [pending, start] = useTransition();
  const lock = useRef(false);
  const list =
    directory?.area === area && directory.folder === folder
      ? directory.list
      : null;
  const directId =
    card.data.direct === true && typeof card.data.fileId === "number"
      ? card.data.fileId
      : undefined;
  // The direct button opens a minimal card; stored proposals also include the verified source name.
  const fileId =
    directId ??
    (card.data.action === "save" &&
    !card.data.sourceName &&
    typeof card.data.fileId === "number"
      ? card.data.fileId
      : undefined);
  useEffect(() => {
    let active = true;
    loadLibraryExtension({ conversationId, requestId, fileId })
      .then((r) => {
        if (!active) return;
        if (!r.success) {
          setNotice(r.message);
          return;
        }
        setInfo(r);
        setDone(r.result ?? result);
        setName(
          r.data.name ??
            (r.data.action === "copy"
              ? "Bản sao " + r.sourceName
              : r.sourceName),
        );
        const initial =
          r.areas.find((a) => a.key === r.data.area) ??
          r.areas.find((a) => a.tab === "ca-nhan") ??
          r.areas[0];
        setArea(initial.key);
        setFolder(initial.key === r.data.area ? (r.data.folder ?? null) : null);
      })
      .catch(() => {
        if (active) setNotice("Chưa tải được thông tin thư viện.");
      });
    return () => {
      active = false;
    };
  }, [conversationId, requestId, fileId, result]);
  const action = info?.data.action;
  const destination =
    !!action && ["save", "copy", "folder", "move"].includes(action);
  const needsName =
    !!action && ["save", "copy", "folder", "rename"].includes(action);
  useEffect(() => {
    if (!area || !destination || done) return;
    let live = true;
    folderDestinations(area, folder)
      .then((r) => {
        if (!live) return;
        if (r.success) setDirectory({ area, folder, list: r });
        else setNotice(r.message);
      })
      .catch(() => {
        if (live) setNotice("Chưa tải được thư mục đích.");
      });
    return () => {
      live = false;
    };
  }, [area, folder, destination, done]);
  if (done)
    return (
      <div role="status" className="space-y-2 text-sm">
        <p>{done.message}</p>
        {done.id && action !== "remove" && card.data.action !== "remove" && (
          <Link
            className="underline"
            href={`/documents/${done.id}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Mở tài liệu
          </Link>
        )}
      </div>
    );
  const blocked = disabled || pending;
  return (
    <div className="space-y-3">
      {info && action && (
        <>
          <h3 className="font-semibold">{libraryLabels[action]}</h3>
          {info.sourceName && (
            <p className="break-words text-sm">{info.sourceName}</p>
          )}
          {action === "save" && info.savedCopies.length > 0 && (
            <div className="space-y-1 text-sm">
              <p className="text-muted-foreground">Bản đã lưu trong thư viện</p>
              {info.savedCopies.map((copy) => (
                <Link
                  key={copy.id}
                  href={`/documents/${copy.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block break-words underline"
                >
                  {copy.name} · {copy.area}
                </Link>
              ))}
            </div>
          )}
          {needsName && (
            <label className="block text-sm">
              {action === "folder" ? "Tên thư mục" : "Tên tài liệu"}
              <Input
                disabled={blocked}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={action === "folder" ? 160 : 255}
              />
            </label>
          )}
          {destination && (
            <>
              <label className="block text-sm">
                Khu vực lưu
                <select
                  className="block h-10 w-full rounded-md border bg-background px-3"
                  value={area}
                  disabled={blocked || action === "move"}
                  onChange={(e) => {
                    setArea(e.target.value);
                    setFolder(null);
                    setNotice("");
                  }}
                >
                  {info.areas.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>
              {list && (
                <FolderChoices
                  list={list}
                  rootLabel="Thư mục gốc"
                  pending={blocked}
                  browse={setFolder}
                />
              )}
              {area &&
                info.areas.find((a) => a.key === area)?.tab !== "ca-nhan" && (
                  <p className="text-sm text-muted-foreground">
                    Người có quyền xem khu vực này sẽ đọc được tài liệu.
                  </p>
                )}
            </>
          )}
          {action === "remove" && (
            <p className="text-sm">Tài liệu sẽ được đưa vào mục Đã gỡ.</p>
          )}
          <Button
            tone={action === "remove" ? "danger" : action === "folder" || action === "copy" ? undefined : "info"}
            disabled={
              blocked || (destination && !list) || (needsName && !name.trim())
            }
            onClick={() => {
              if (lock.current) return;
              lock.current = true;
              onBusy(true);
              setNotice("");
              start(async () => {
                try {
                  const r = await confirmLibraryExtension(
                    { conversationId, requestId, fileId },
                    { area, folder, name },
                  );
                  if (r.success) {
                    setDone(r);
                    onConfirmed?.({ id: r.id, message: r.message });
                  } else setNotice(r.message);
                } catch {
                  setNotice("Chưa xác nhận được kết quả. Mở lại bản đề xuất.");
                } finally {
                  lock.current = false;
                  onBusy(false);
                }
              });
            }}
          >
            {pending ? "Đang lưu…" : libraryLabels[action]}
          </Button>
        </>
      )}
      {!info && !notice && (
        <p role="status" className="text-sm">
          Đang tải thư viện…
        </p>
      )}
      {notice && (
        <p role="alert" className="text-sm text-destructive">
          {notice}
        </p>
      )}
    </div>
  );
}
