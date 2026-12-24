"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Archive, ArchiveRestore, CircleStop, Ellipsis, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { changeContractLifecycle } from "@/actions/contract-lifecycle";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import type { ContractRow } from "@/lib/contract";
import { contractLifecycleSchema } from "@/lib/validations/contract";
import { cn } from "@/lib/utils";
import { detailHref } from "./contract-view";

const actions = {
  shelve: { label: "Cất bản nháp", icon: Archive, success: "Đã cất bản nháp" },
  resume: { label: "Làm tiếp", icon: ArchiveRestore, success: "Đã mở lại bản nháp" },
  stop: { label: "Dừng hồ sơ", icon: CircleStop, success: "Đã dừng hồ sơ" },
};

type Props = Pick<ContractRow, "id" | "code"> & {
  action: NonNullable<ContractRow["lifecycle"]>;
  revision: number;
  backHref?: string;
  beforeAction?: () => boolean;
};

export function ContractLifecycleMenu({ action, id, code, revision, backHref, beforeAction }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const sending = useRef(false);
  const { label, icon: Icon, success } = actions[action];
  const stop = action === "stop";
  const form = useForm({
    resolver: zodResolver(contractLifecycleSchema.pick({ reason: true })),
    defaultValues: { reason: "" },
  });
  const { isSubmitting, errors } = form.formState;

  async function submit({ reason }: { reason?: string }) {
    if (sending.current || (beforeAction && !beforeAction())) return;
    sending.current = true;
    try {
      const result = await changeContractLifecycle({ id, revision, action, reason: stop ? reason : undefined });
      if (!result.success) {
        const message = result.fieldErrors?.reason?.[0];
        if (message) form.setError("reason", { message }, { shouldFocus: true });
        else form.setError("root", { message: result.error });
        return;
      }
      setOpen(false);
      toast.success(success + " " + code + ".", {
        description: action === "shelve" ? "Lọc trạng thái “Đã cất” để làm tiếp." : undefined,
      });
      if (action === "resume" && backHref) router.push(detailHref(id, backHref));
      else router.refresh();
    } catch {
      form.setError("root", { message: "Chưa rõ kết quả. Hãy kiểm tra kết nối và tải lại hồ sơ." });
    } finally {
      sending.current = false;
    }
  }

  return <Popover open={open} onOpenChange={next => {
    if (!sending.current && (!next || !beforeAction || beforeAction())) setOpen(next);
  }}>
    <PopoverTrigger asChild>
      <Button type="button" variant="ghost" size="icon-lg" aria-label={"Thao tác với " + code} title={label}
        className={cn("text-muted-foreground aria-expanded:bg-control-hover aria-expanded:text-foreground",
          backHref && "absolute top-1.5 right-1.5 z-10 @min-[52rem]:relative @min-[52rem]:inset-auto")}>
        <Ellipsis aria-hidden className="size-5" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="end" aria-label={"Thao tác với " + code}
      className={cn("max-h-[var(--radix-popover-content-available-height)] max-w-[calc(100vw-2rem)] overflow-y-auto text-sm",
        stop ? "w-80 p-3" : "w-48 p-1")}>
      <Form {...form}>
        <form onSubmit={event => form.handleSubmit(submit)(event)} className="space-y-3" noValidate>
          {stop && <FormField control={form.control} name="reason" render={({ field, fieldState }) => <FormItem>
            <FormDescription>Dừng {code} sẽ kết thúc các lượt đang xử lý. Tệp và lịch sử vẫn được giữ lại.</FormDescription>
            <FormLabel>Lý do dừng (tùy chọn)</FormLabel>
            <FormControl><Textarea {...field} rows={2} readOnly={isSubmitting}
              className={cn(!fieldState.invalid && "focus-visible:border-transfer-ink focus-visible:ring-transfer/20")} /></FormControl>
            <FormMessage />
          </FormItem>} />}
          {errors.root && <p role="alert" className="px-1 text-negative-ink">{errors.root.message}</p>}
          <Button type="submit" disabled={isSubmitting} variant={stop ? "default" : "ghost"}
            tone={stop ? "danger" : action === "resume" ? "info" : "neutral"}
            className={cn("min-h-10 w-full", !stop && "justify-start")}>
            {isSubmitting ? <Loader2 aria-hidden className="animate-spin" /> : <Icon aria-hidden />}{label}
          </Button>
        </form>
      </Form>
    </PopoverContent>
  </Popover>;
}
