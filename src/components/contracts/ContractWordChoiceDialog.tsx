"use client";

import { useId } from "react";
import { RadioGroup } from "radix-ui";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { versionLabel, type ContractWordChoice } from "@/lib/contract";

export type WordPosition = {commentId: number; offset: number};
export type PendingChoice = {
  version: number;
  revision: number;
  ids: number[];
  positions: WordPosition[];
  choice: ContractWordChoice;
  message: string;
  error?: string;
};

type Props = {
  pending: PendingChoice;
  busy: boolean;
  stale: boolean;
  onClose: () => void;
  onManual?: () => void;
  onConfirm: (positions: WordPosition[]) => void;
};

export function ContractWordChoiceDialog({pending, busy, stale, onClose, onManual, onConfirm}: Props) {
  const {choice: {commentId, choices}, ids, positions} = pending;
  const label = useId();
  const fullNumber = choices.length === 1 && /^0\d{11}$/.test(choices[0].original)
    && /^0\d{11}$/.test(choices[0].replacement);
  const form = useForm<{offset: string}>({
    defaultValues: {offset: ""},
    resolver: zodResolver(z.object({
      offset: z.string().refine(value => choices.some(c => String(c.offset) === value),
        fullNumber ? "Hãy chọn số đầy đủ sau khi đối chiếu." : "Hãy chọn vị trí cần sửa."),
    })),
  });
  return <Dialog open onOpenChange={open => {if (!open && !busy) onClose();}}>
    <DialogContent showCloseButton={false} className="max-h-[85dvh] w-[95vw] max-w-[95vw] overflow-y-auto p-4 sm:max-w-xl sm:p-6"
      onInteractOutside={event => event.preventDefault()}>
      <DialogHeader className="min-w-0 text-left">
        <DialogTitle>{fullNumber ? "Xác nhận số đầy đủ" : "Chọn đoạn cần sửa trong Word"}</DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">{pending.message}</DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form className="min-w-0 space-y-3" noValidate onSubmit={form.handleSubmit(({offset}) => {
          if (!busy && !stale) onConfirm([...positions, {commentId, offset:Number(offset)}]);
        })}>
          <FormField control={form.control} name="offset" render={({field}) => <FormItem className="min-w-0">
            <FormLabel id={label} required>{fullNumber ? "Đối chiếu số gốc và số thay thế" : "Vị trí trong bản trình " + versionLabel(pending.version)}</FormLabel>
            <FormControl>
              <RadioGroup.Root className="grid min-w-0 gap-2" value={field.value} onValueChange={field.onChange}
                aria-labelledby={label} aria-required disabled={busy || stale} onBlur={field.onBlur}>
                {choices.map((item,index) => <RadioGroup.Item key={item.offset} value={String(item.offset)}
                  ref={index === 0 ? field.ref : undefined}
                  className="flex min-w-0 items-start gap-2 rounded-lg border px-3 py-2.5 text-left text-sm hover:bg-control-hover focus-visible:outline-ring disabled:opacity-75 data-[state=checked]:border-transfer-ink data-[state=checked]:bg-status-progress-soft/60">
                  <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border border-transfer-ink">
                    <RadioGroup.Indicator className="size-2 rounded-full bg-transfer-ink" />
                  </span>
                  <span className="min-w-0 space-y-1.5 [overflow-wrap:anywhere]">
                    {!fullNumber && <span className="block font-semibold text-transfer-ink">Vị trí {item.occurrence}</span>}
                    <span className="block whitespace-pre-wrap">{item.before}<mark className="rounded bg-warning-ink/15 font-semibold text-warning-ink">{item.original}</mark>{item.after}</span>
                    <span className="block text-xs text-muted-foreground">Đổi thành <ins className="text-sm font-semibold whitespace-pre-wrap text-positive-ink underline-offset-2">{item.replacement}</ins></span>
                  </span>
                </RadioGroup.Item>)}
              </RadioGroup.Root>
            </FormControl>
            <FormMessage />
          </FormItem>} />
          {ids.length > 1 && <p className="text-sm text-muted-foreground">
            Cả {ids.length} đề xuất sẽ được áp dụng cùng lúc sau khi xác nhận đủ vị trí.
          </p>}
          <FormRequiredHint />
          {(stale || pending.error) && <p role="alert" className="text-sm text-negative-ink">
            {stale ? "Hồ sơ đã thay đổi. Hãy đóng hộp thoại và kiểm tra lại bản đang soạn." : pending.error}
          </p>}
          <DialogFooter className="flex-row flex-wrap justify-end">
            <Button type="button" className="min-h-10" disabled={busy} variant="outline" onClick={onClose}>Hủy</Button>
            {onManual && <Button type="button" className="min-h-10" disabled={busy || stale} variant="outline" onClick={onManual}>
              Đồng ý và tự sửa{ids.length > 1 && ` (${ids.length})`}
            </Button>}
            <Button type="submit" className="min-h-10" tone="positive" disabled={busy || stale}>
              {busy ? <Loader2 aria-hidden className="animate-spin" /> : <Check aria-hidden />}
              {busy ? "Đang xử lý…" : "Xác nhận"}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </DialogContent>
  </Dialog>;
}
