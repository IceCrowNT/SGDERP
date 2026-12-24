"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Ellipsis, Loader2, PencilLine, Save } from "lucide-react";
import { toast } from "sonner";
import { getContractRegisterEdit, updateContractRegister } from "@/actions/contract-register";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { contractRegisterFieldsSchema } from "@/lib/validations/contract";
import { ContractRegisterFields, RegisterLocation, RegisterScan, registerFieldError } from "./ContractRegisterFields";

type RecordData = Extract<Awaited<ReturnType<typeof getContractRegisterEdit>>, {success:true}>;
const schema = z.object({
  fields: contractRegisterFieldsSchema,
  locationId: z.string(),
  location: z.string().trim().max(500, "Nơi lưu tối đa 500 ký tự."),
});

export function ContractRegisterEditDialog({id, compact}: {id:number; compact?:boolean}) {
  const [menu, setMenu] = useState(false);
  const [record, setRecord] = useState<RecordData>();
  const [loading, setLoading] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  async function load() {
    if (loading) return;
    setMenu(false);
    setLoading(true);
    try {
      const result = await getContractRegisterEdit(id);
      if (result.success) setRecord(result);
      else toast.error(result.error);
    } catch {
      toast.error("Chưa tải được thông tin sổ hợp đồng. Hãy kiểm tra kết nối và thử lại.");
    } finally {
      setLoading(false);
    }
  }

  return <>
    {compact ? <Popover open={menu} onOpenChange={setMenu}>
      <PopoverTrigger asChild>
        <Button type="button" ref={trigger} variant="ghost" size="icon-lg" disabled={loading}
          aria-label="Thao tác với hồ sơ" title="Cập nhật thông tin"
          className="absolute top-1.5 right-1.5 z-10 text-muted-foreground @min-[52rem]:relative @min-[52rem]:inset-auto">
          {loading ? <Loader2 aria-hidden className="animate-spin" /> : <Ellipsis aria-hidden className="size-5" />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Thao tác với hồ sơ" className="p-1">
        <Button type="button" variant="ghost" className="min-h-10" onClick={load}>
          <PencilLine aria-hidden />Cập nhật thông tin
        </Button>
      </PopoverContent>
    </Popover> : <Button type="button" ref={trigger} tone="info" variant="outline" disabled={loading} className="min-h-10" onClick={load}>
      {loading ? <Loader2 aria-hidden className="animate-spin" /> : <PencilLine aria-hidden />}Cập nhật thông tin
    </Button>}
    {record && <EditForm id={id} record={record} close={() => setRecord(undefined)} restore={() => trigger.current?.focus()} />}
  </>;
}

function EditForm({id, record, close, restore}: {id:number; record:RecordData; close:()=>void; restore:()=>void}) {
  const router = useRouter();
  const pending = useRef(false);
  const selected = record.locations.find(option => option.label === record.location);
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { fields:record.fields, locationId:selected ? String(selected.id) : "", location:selected ? "" : record.location },
  });
  const {isSubmitting, isDirty, errors} = form.formState;

  async function save({fields, location, locationId}: z.infer<typeof schema>) {
    if (pending.current) return;
    pending.current = true;
    try {
      const result = await updateContractRegister({
        id, revision:record.revision, fields, ...(locationId ? {locationId:Number(locationId)} : {location}),
      });
      if (!result.success) {
        form.setError("root", {message:result.error});
        const issue = registerFieldError(result.fieldErrors);
        if (issue) form.setError(issue.path, {message:issue.message}, {shouldFocus:true});
        for (const name of ["locationId", "location"] as const) {
          const message = result.fieldErrors?.[name]?.[0];
          if (message) form.setError(name, {message}, {shouldFocus:true});
        }
        return;
      }
      close();
      toast.success("Đã cập nhật thông tin sổ hợp đồng.");
      router.refresh();
    } catch {
      form.setError("root", {message:"Chưa xác nhận được kết quả. Hãy kiểm tra kết nối và hồ sơ trước khi thử lại."});
    } finally {
      pending.current = false;
    }
  }

  return <Dialog open onOpenChange={open => { if (!open && !pending.current) close(); }}>
    <DialogContent showCloseButton={!isSubmitting}
      className="max-h-[85dvh] w-[95vw] max-w-[95vw] gap-3 overflow-y-auto p-4 [overflow-wrap:anywhere] sm:max-w-[50rem] sm:p-6"
      onCloseAutoFocus={event => { event.preventDefault(); restore(); }}
      onInteractOutside={event => { if (isDirty || pending.current) event.preventDefault(); }}>
      <DialogHeader className="min-w-0 text-left">
        <DialogTitle className="pr-8 text-xl leading-snug font-bold">Cập nhật thông tin</DialogTitle>
        <DialogDescription>{record.code} · {record.fields.title}</DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form className="min-w-0 space-y-3 text-sm" noValidate
          onSubmit={event => void form.handleSubmit(save, () => toast.error("Kiểm tra các trường được đánh dấu."))(event)}>
          <RegisterScan id={id} scanId={record.scanId} />
          <ContractRegisterFields id={id} scanId={record.scanId} />
          <RegisterLocation locations={record.locations} max={500} />
          {errors.root?.message && <p role="alert" className="text-negative-ink">{errors.root.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-10" disabled={isSubmitting} onClick={close}>Quay lại</Button>
            <Button type="submit" tone="positive" className="min-h-10" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 aria-hidden className="animate-spin" /> : <Save aria-hidden />}Lưu thay đổi
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </DialogContent>
  </Dialog>;
}
