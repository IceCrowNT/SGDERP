"use client";
import { useId, useRef, useState, useTransition } from "react";
import Image from "next/image";
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Ban, Check, ChevronRight, Move, RotateCw, MapPin, Monitor, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { useForm, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage, FormRequiredHint } from "@/components/ui/form";
import { saveOfficePlacement } from "@/actions/office-placement";
import { chairNames, deskNames, PlacementSchema, placementError, placementSize, type PlacementDraft, type PlacementInput } from "@/lib/office-3d/placement";
import type { PlacedObject, BuildingRoomData } from "@/lib/office-3d/building-mapping";
import { cn } from "@/lib/utils";

const deskOptions = [
  ["MAC_DINH", deskNames.MAC_DINH],
  ["QUAY_LE_TAN", deskNames.QUAY_LE_TAN],
  ["BAN_TONG_GIAM_DOC", "Tổng giám đốc"],
] as const;
const chairOptions = [[null, "Không ghế"], ["XAM", chairNames.XAM], ["HONG", chairNames.HONG]] as const;

function ModelPicker<T extends string | null>({ label, options, value, onChange, measure }: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
  measure?: string;
}) {
  const name = useId();
  return (
    <fieldset className="min-w-0" aria-label={label}>
      <legend className="w-full">
        <span className="flex items-center justify-between gap-2 text-sm font-semibold">
          {label}
          {measure && <span aria-live="polite" className="text-[13px] font-normal text-muted-foreground">{measure}</span>}
        </span>
      </legend>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {options.map(([id, title]) => (
          <label key={id ?? "none"} className="relative flex min-w-0 cursor-pointer">
            <Input type="radio" name={name} value={id ?? "none"} checked={value === id}
              onChange={() => onChange(id)}
              className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0" />
            <span className={cn(
              "flex w-full flex-col items-center gap-1.5 rounded-xl border px-1 py-2 text-center text-xs font-medium tracking-tight transition-colors sm:py-2.5 sm:text-[13px]",
              "peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background peer-disabled:opacity-60",
              value === id ? "border-primary bg-primary/5 text-nav-selected ring-1 ring-primary ring-inset dark:bg-primary/15" : "peer-hover:bg-control-hover",
            )}>
              <span className="flex aspect-[320/252] w-full max-w-28 items-center justify-center">
                {id === null ? <Ban aria-hidden="true" className="size-6 text-muted-foreground" /> :
                  <Image unoptimized src={`/office-3d/models/${id}.webp`} alt="" width={320} height={252} className="h-auto w-full" />}
              </span>
              {title}
              {value === id && <Check aria-hidden="true" strokeWidth={3} className="absolute top-1 right-1 size-[18px] rounded-full bg-primary p-0.5 text-primary-foreground" />}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function PlacementEditor({ draft, roomName, objects, availablePoints = [], directPoint = false, moving, onMovingChange, onChange, onCancel, onSaved, onBusy }: {
  draft:PlacementDraft; roomName:string; objects:PlacedObject[];
  availablePoints?: BuildingRoomData["availablePoints"]; directPoint?:boolean;
  moving:boolean; onMovingChange:(value:boolean)=>void;
  onChange:(value:PlacementDraft)=>void; onCancel:()=>void; onSaved:(key:string)=>void; onBusy:(busy:boolean)=>void;
}) {
  const [pending,start] = useTransition();
  const [error,setError] = useState("");
  const editingDesk = Boolean(draft.id) && draft.kind === "BAN";
  const readOnlyName = Boolean(draft.locationId) && !draft.id;
  const model = draft.model ?? "MAC_DINH";
  const [width, depth] = placementSize(draft);
  // Keep an unsaved choice while trying other desks, without sending a chair with those desks.
  const standardChair = useRef(draft.chair ?? null);
  const {point,...metadata}=draft;
  const form = useForm<PlacementInput>({resolver:zodResolver(PlacementSchema),values:{...metadata,x:point?.x ?? 0,z:point?.z ?? 0}});
  const geometryError = draft.point ? placementError(draft.roomKey,{...draft,...draft.point},objects.filter(o => o.roomKey === draft.roomKey && o.id !== draft.id)) : null;
  function move(dx:number,dz:number) {
    const p = draft.point ?? {x:0,z:0};
    onChange({...draft,point:{x:Number((p.x+dx).toFixed(2)),z:Number((p.z+dz).toFixed(2))}});
  }
  return <Form {...form}><form noValidate aria-label="Bố trí vị trí trên 3D" className={editingDesk ? "flex min-h-full flex-col" : "space-y-4"} onSubmit={form.handleSubmit(data => {
    setError("");
    if (!draft.point) {setError("Chọn điểm đặt trên mặt bằng hoặc dùng nút Đặt giữa phòng.");return;}
    if (geometryError) {setError(geometryError);return;}
    start(async()=>{
      onBusy(true);
      try {
        const result=await saveOfficePlacement(data);
        if (!result.success) {
          setError(result.message);
          if ("fieldErrors" in result && result.fieldErrors) for (const [key,messages] of Object.entries(result.fieldErrors)) {
            if(messages?.[0]) form.setError(key as FieldPath<PlacementInput>,{message:messages[0]},{shouldFocus:true});
          }
          return;
        }
        toast.success(draft.id ? "Đã cập nhật bố trí" : draft.locationId ? "Đã đặt model cho vị trí" : "Đã tạo vị trí. Bạn có thể gắn tài sản ngay.");
        onSaved(result.pointKey);
      } catch {setError("Kết nối bị gián đoạn. Hãy cập nhật dữ liệu trước khi thử lại.");}
      finally {onBusy(false);}
    });
  },()=>setError("Kiểm tra các trường được đánh dấu."))}>
    {!editingDesk && <>
      <div><h3 className="text-lg font-semibold">{draft.id ? "Chỉnh bố trí" : "Thêm vị trí trên 3D"}</h3><p className="mt-1 text-sm text-muted-foreground">{roomName}</p></div>
      <FormRequiredHint/>
    </>}
    <fieldset disabled={pending} className={cn("min-w-0 space-y-4", editingDesk && "flex-1 px-4 py-3 md:space-y-5 md:p-5")}>
      {!draft.id && !directPoint && availablePoints.length > 0 && <div className="space-y-2">
        <label htmlFor="placement-source" className="text-sm font-medium">Vị trí</label>
        <Select value={draft.locationId ? String(draft.locationId) : "new"} onValueChange={value=>{
          const option=availablePoints.find(p=>String(p.id)===value);
          standardChair.current = null;
          onChange({...draft,locationId:option?.id,locationVersion:option?.version,name:option?.name ?? "",kind:option?.kind ?? "BAN",model:"MAC_DINH",chair:null,width:undefined,depth:undefined});
        }}><SelectTrigger id="placement-source" className="w-full"><SelectValue/></SelectTrigger><SelectContent>
          <SelectItem value="new">Tạo vị trí mới</SelectItem>
          {availablePoints.map(p=><SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
        </SelectContent></Select>
      </div>}
      <FormField control={form.control} name="name" render={({field})=><FormItem>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <FormLabel required={!readOnlyName}>Tên vị trí</FormLabel>
          {editingDesk && <FormRequiredHint/>}
        </div><FormControl>
        <Input {...field} className="h-10" aria-required={!readOnlyName} readOnly={readOnlyName} maxLength={255} placeholder="Ví dụ: Bàn IT, Góc máy in" onChange={e=>{field.onChange(e);onChange({...draft,name:e.target.value});}}/>
      </FormControl><FormMessage/></FormItem>}/>
      {!editingDesk && <FormField control={form.control} name="kind" render={()=><FormItem><FormLabel required={!draft.id && !draft.locationId}>Loại vị trí</FormLabel>
      <div role="group" aria-label="Loại vị trí" className="grid grid-cols-2 gap-2">
        {([['BAN','Bàn làm việc',Monitor],['DIEM','Điểm thiết bị',MapPin]] as const).map(([kind,label,Icon]) =>
          <Button key={kind} type="button" disabled={Boolean(draft.id || draft.locationId)} aria-pressed={draft.kind===kind} variant={draft.kind===kind ? "secondary":"outline"}
            className="h-auto min-h-16 flex-col whitespace-normal px-2 text-xs" onClick={()=>{
              if (kind !== draft.kind) {
                standardChair.current = null;
                onChange({...draft,kind,model:"MAC_DINH",chair:null,width:undefined,depth:undefined});
              }
            }}><Icon className="size-5"/>{label}</Button>)}
      </div><FormMessage/></FormItem>}/>}
      {draft.kind === "BAN" && <>
        <FormField control={form.control} name="model" render={() => <FormItem>
          <ModelPicker label="Mẫu bàn" options={deskOptions} value={model}
            measure={`${Math.round(width * 100)} × ${Math.round(depth * 100)} cm`}
            onChange={value => {
              const original = objects.find(o => o.id === draft.id && (o.model ?? "MAC_DINH") === value);
              onChange({ ...draft, model: value, width: original?.width, depth: original?.depth,
                chair: value === "MAC_DINH" ? standardChair.current : null });
            }} />
          <FormMessage/>
        </FormItem>}/>
        {model === "MAC_DINH" && <FormField control={form.control} name="chair" render={() => <FormItem>
          <ModelPicker label="Ghế" options={chairOptions} value={draft.chair ?? null} onChange={chair => {
            standardChair.current = chair;
            onChange({...draft,chair});
          }} />
          <FormMessage/>
        </FormItem>}/>}
      </>}
      <details open={!editingDesk || moving} className={editingDesk ? "border-y" : undefined}
        onToggle={event => {
          if (editingDesk && event.currentTarget.open !== moving) onMovingChange(event.currentTarget.open);
        }}>
        <summary hidden={!editingDesk} className={editingDesk ?
          "flex min-h-12 cursor-pointer list-none items-center gap-2 text-sm font-medium hover:bg-control-hover focus-visible:outline-2 focus-visible:outline-ring md:min-h-14 [&::-webkit-details-marker]:hidden" : undefined}
          onClick={event => { if (pending) event.preventDefault(); }}>
          <Move className="size-4" aria-hidden="true"/>Vị trí và hướng bàn
          <ChevronRight aria-hidden="true" className={cn("ml-auto size-4 text-muted-foreground transition-transform", moving && "rotate-90")} />
        </summary>
      <div className={cn("space-y-4", editingDesk && "pb-4")}>
      <div className="rounded-lg bg-muted p-3 text-sm"><p className="mb-1 font-medium">Điểm đặt <span className="text-destructive" aria-hidden="true">*</span></p>Bấm vào khoảng trống trên mặt bằng để đặt. Dùng các nút bên dưới để tinh chỉnh.</div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <div className="grid grid-cols-3 gap-1 [&_button]:size-10">
          <span/><Button type="button" size="icon" variant="outline" aria-label="Dịch lên" onClick={()=>move(0,-.2)}><ArrowUp className="size-4"/></Button><span/>
          <Button type="button" size="icon" variant="outline" aria-label="Dịch trái" onClick={()=>move(-.2,0)}><ArrowLeft className="size-4"/></Button>
          <Button type="button" size="icon" variant="outline" aria-label="Đặt giữa phòng" title="Đặt giữa phòng" onClick={()=>onChange({...draft,point:{x:0,z:0}})}><MapPin className="size-4"/></Button>
          <Button type="button" size="icon" variant="outline" aria-label="Dịch phải" onClick={()=>move(.2,0)}><ArrowRight className="size-4"/></Button>
          <span/><Button type="button" size="icon" variant="outline" aria-label="Dịch xuống" onClick={()=>move(0,.2)}><ArrowDown className="size-4"/></Button><span/>
        </div>
        <Button type="button" variant="outline" className="h-10" onClick={()=>onChange({...draft,angle:((draft.angle+90)%360) as 0|90|180|270})}><RotateCw className="size-4"/>Xoay 90°</Button>
      </div>
      <p className="text-xs text-muted-foreground">Bố trí minh họa, chưa kiểm tra toàn bộ cửa và lối đi. Hãy đặt theo thực tế.{!draft.id && " Không tạo hồ sơ tài sản khi thêm bàn."}</p>
      </div>
      </details>
    </fieldset>
    {!editingDesk && !geometryError && <p role="status" className="text-sm text-muted-foreground">{draft.point ? "Đã chọn điểm đặt. Bố trí này chưa được lưu." : "Chưa chọn điểm đặt."}</p>}
    <div className={cn("sticky bottom-0 z-10 space-y-2 border-t bg-background py-2", editingDesk && "px-4 md:p-5 md:pt-4")}>
      {geometryError && <p role="status" className="text-sm text-destructive">{geometryError}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-11 min-w-20" disabled={pending} onClick={onCancel}>Hủy</Button>
        <Button tone="info" type="submit" className="h-11 flex-1" disabled={pending || Boolean(geometryError)}>
          {pending ? <Loader2 className="size-4 animate-spin"/> : editingDesk && <Check/>}
          {pending ? "Đang lưu…" : editingDesk ? "Lưu thay đổi" : "Lưu vị trí"}
        </Button>
      </div>
    </div>
  </form></Form>;
}
