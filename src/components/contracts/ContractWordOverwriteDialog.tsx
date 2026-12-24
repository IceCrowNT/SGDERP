"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Props = {
  file: File | undefined;
  description: string;
  onConfirm: (file: File) => void;
  onCancel: () => void;
};

export function ContractWordOverwriteDialog({file, description, onConfirm, onCancel}: Props) {
  if (!file) return null;
  return <Dialog open onOpenChange={open => { if (!open) onCancel(); }}>
    <DialogContent showCloseButton={false} className="max-h-[85dvh] w-[95vw] overflow-y-auto sm:max-w-md">
      <DialogHeader className="min-w-0 text-left">
        <DialogTitle className="leading-snug">Ghi đè bằng bản {/\.pdf$/i.test(file.name) ? "PDF" : "Word"} mới?</DialogTitle>
        <DialogDescription className="leading-relaxed">
          <span className="mb-2 block font-medium text-foreground [overflow-wrap:anywhere]">{file.name}</span>
          {description}
        </DialogDescription>
      </DialogHeader>
      <DialogFooter className="flex-row justify-end">
        <Button type="button" variant="outline" className="min-h-10" onClick={onCancel}>Hủy</Button>
        <Button type="button" tone="danger" className="min-h-10" onClick={() => onConfirm(file)}>Ghi đè</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
