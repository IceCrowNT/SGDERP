"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { Loader2, Pencil, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { saveContractDraft } from "@/actions/contract";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import type { ContractDraftInput, ContractSaveResult } from "@/lib/contract";
import { createRequestId } from "@/lib/request-id";
import { contractDraftSchema } from "@/lib/validations/contract";
import { detailHref, formatAmount } from "./contract-view";

type DraftProps = { draft?: Omit<ContractDraftInput, "requestId">; backHref: string };
const textFields = [
  ["title", "Tên hợp đồng", 255],
  ["type", "Loại hợp đồng", 100],
  ["number", "Số hợp đồng", 100],
  ["partner", "Tên đối tác", 255],
  ["taxCode", "Mã số thuế đối tác", 50],
] as const;

export function ContractDraftDialog({ draft, backHref }: DraftProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const saving = useRef(false);
  const form = useForm<ContractDraftInput>({ resolver: zodResolver(contractDraftSchema) });
  const { isSubmitting, isDirty, errors } = form.formState;
  const needsCurrency = !!useWatch({ control: form.control, name: "amount" })?.trim();

  function changeOpen(next: boolean) {
    if (saving.current) return;
    if (next) {
      form.reset({
        title: "", number: "", type: "", partner: "", taxCode: "", amount: "", currency: "VND",
        ...draft, requestId: createRequestId(),
      });
    }
    setOpen(next);
  }

  async function save(input: ContractDraftInput) {
    if (saving.current) return;
    saving.current = true;
    try {
      const result: ContractSaveResult = await saveContractDraft(input);
      if (!result.success) {
        form.setError("root", { message: result.error });
        let focus = true;
        for (const [field, messages] of Object.entries(result.fieldErrors ?? {})) {
          if (!messages?.[0]) continue;
          form.setError(field as keyof ContractDraftInput, { message: messages[0] }, { shouldFocus: focus });
          focus = false;
        }
        return;
      }
      toast.success(draft ? "Đã cập nhật bản nháp." : "Đã tạo hồ sơ hợp đồng.");
      setOpen(false);
      if (draft) router.refresh();
      else router.push(detailHref(result.id, backHref));
    } catch {
      form.setError("root", { message: "Chưa xác nhận được kết quả lưu. Kiểm tra kết nối và thử lại." });
    } finally {
      saving.current = false;
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button size="lg">{draft ? <><Pencil aria-hidden />Sửa bản nháp</> : <><Plus aria-hidden />Lập hợp đồng</>}</Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false} className="max-h-[85dvh] w-[95vw] scroll-pb-20 gap-0 overflow-y-auto p-0 sm:max-w-xl"
        onInteractOutside={event => { if (isDirty || isSubmitting) event.preventDefault(); }}>
        <DialogHeader className="px-5 pt-5 text-left">
          <DialogTitle>{draft ? "Sửa bản nháp" : "Lập hợp đồng"}</DialogTitle>
          <DialogDescription>Thông tin được lưu dưới dạng bản nháp. Bạn có thể bổ sung trước khi trình duyệt.</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form noValidate onSubmit={event => void form.handleSubmit(save, () => toast.error("Kiểm tra các trường được đánh dấu."))(event)}>
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {textFields.map(([name, label, maxLength]) => (
                <FormField key={name} control={form.control} name={name} render={({ field }) => (
                  <FormItem className={name === "title" ? "sm:col-span-2" : "content-start"}>
                    <FormLabel required={name === "title"}>{label}</FormLabel>
                    <FormControl>
                      <Input {...field} aria-required={name === "title"} maxLength={maxLength} readOnly={isSubmitting} className="h-10" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              ))}
              <FormField control={form.control} name="amount" render={({ field }) => (
                <FormItem className="content-start">
                  <FormLabel>Giá trị hợp đồng</FormLabel>
                  <FormControl>
                    <Input {...field} inputMode="decimal" readOnly={isSubmitting} className="h-10 tabular-nums"
                      onChange={event => field.onChange(event.target.value.replace(",", "."))} />
                  </FormControl>
                  <FormDescription>{/^\d{1,18}(\.\d{1,2})?$/.test(field.value)
                    ? formatAmount(field.value) : "Nhập liền các chữ số, ví dụ 120000000."}</FormDescription>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="currency" render={({ field }) => (
                <FormItem className="content-start">
                  <FormLabel required={needsCurrency}>Tiền tệ</FormLabel>
                  <FormControl>
                    <Input {...field} aria-required={needsCurrency} maxLength={3} autoCapitalize="characters" placeholder="VND" readOnly={isSubmitting}
                      className="h-10" onChange={event => field.onChange(event.target.value.toUpperCase())} />
                  </FormControl>
                  <FormDescription>Ví dụ VND, USD, EUR.</FormDescription>
                  <FormMessage />
                </FormItem>
              )} />
              <FormRequiredHint />
            </div>
            <div className="sticky bottom-0 border-t bg-background px-5 py-3">
              {errors.root?.message && <p role="alert" className="mb-3 text-sm text-negative-ink">{errors.root.message}</p>}
              <DialogFooter className="flex-row justify-end">
                <Button type="button" variant="outline" className="min-h-10" onClick={() => changeOpen(false)} disabled={isSubmitting}>Hủy</Button>
                <Button type="submit" tone="info" className="min-h-10" disabled={isSubmitting}>
                  {isSubmitting ? <><Loader2 aria-hidden className="animate-spin" />Đang lưu…</> : <><Save aria-hidden />Lưu nháp</>}
                </Button>
              </DialogFooter>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
