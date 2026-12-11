import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import { hasPermission, type SessionUser } from "./auth";
import { RoomLinkError } from "./office-3d/room-link";
import { AssetError } from "./asset-mutations";
import { BulkAssetInput, assetFieldLabels, canUse } from "./ai-asset-extension";
import { assetSelection, serializeAsset } from "./asset-mutations";
import { assetFormValues } from "@/components/assets/asset-form-values";
import { SaveAssetSchema, SaveAssetCategorySchema } from "./validations/asset";
import { InventoryCategorySchema } from "./validations/inventory";
import { getLocationDeletionPreview, getLocationHistory } from "@/actions/location";
import { getAssetHistory } from "@/actions/asset";
import { ASSET_CONDITIONS, ASSET_USAGES } from "./asset-labels";
import { readBuildingMapping } from "./office-3d/building-mapping-server";
import { roomLinkOptions, RoomLinkSchema } from "./office-3d/room-link";
import { resolveBuilding } from "./office-3d/building-mapping";
import { BUILDING_ROOMS, isDirectWorkPoint, isManageableSpace } from "./office-3d/building-layout";
import { PlacementSchema, placementSize, placementError, type PlacementShape } from "./office-3d/placement";
import type { ChatTrace } from "./ai-chat";
import type { ExtensionContext, ExtensionResponse } from "./ai-extension";

const id = z.number().int().positive().max(2147483647);
const byId = z.object({ id }).strict();
const categoryChanges = z
  .object({
    id: id.optional(),
    code: z.string().optional(),
    name: z.string().optional(),
    description: z.string().optional(),
    active: z.boolean().optional(),
    defaultDepreciationMonths: z.number().nullable().optional(),
    kind: z.enum(["TIEU_HAO", "PHU_KIEN"]).optional(),
  })
  .strict();
const categoryLabels: Record<string, string> = {
  code: "Mã loại",
  name: "Tên loại",
  description: "Mô tả",
  active: "Đang sử dụng",
  defaultDepreciationMonths: "Khấu hao mặc định (tháng)",
  kind: "Hạng mục",
};
function display(value: unknown, field?: string) {
  if (value == null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  const text = String(value);
  if (field === "kind") return { TIEU_HAO: "Tiêu hao", PHU_KIEN: "Phụ kiện" }[text] ?? text;
  if (field === "condition") return ASSET_CONDITIONS[text as keyof typeof ASSET_CONDITIONS] ?? text;
  if (field === "usage") return ASSET_USAGES[text as keyof typeof ASSET_USAGES] ?? text;
  return text;
}

const inspectInput = z
  .object({
    ids: z.array(id).min(1).max(100),
    fields: z
      .array(
        z.enum(Object.keys(assetFieldLabels) as [keyof typeof assetFieldLabels, ...(keyof typeof assetFieldLabels)[]]),
      )
      .min(1)
      .max(Object.keys(assetFieldLabels).length),
  })
  .strict();

async function inspectAssets(input: unknown, ctx: ExtensionContext, trace: ChatTrace): Promise<ExtensionResponse> {
  const { ids, fields } = inspectInput.parse(input);
  const assets = await db.tai_san.findMany({
    where: { company_id: ctx.session.companyId, id: { in: ids } },
    select: assetSelection,
    orderBy: { id: "asc" },
  });
  if (assets.length !== new Set(ids).size) throw new AssetError("Một số tài sản đã thay đổi hoặc ngoài phạm vi.");
  const rows = assets.map((asset) => {
    const values = assetFormValues(serializeAsset(asset));
    const displayValues = {
      ...values,
      employeeId: asset.nguoi_su_dung?.ho_ten,
      departmentId: asset.phong_quan_ly?.ten_phong_ban,
      locationId: asset.vi_tri?.ten_vi_tri,
    };
    return {
      id: asset.id,
      code: asset.ma_tai_san,
      name: asset.ten_tai_san,
      fields: Object.fromEntries(fields.map((field) => [field, displayValues[field] ?? null])),
    };
  });
  trace.references.push({ kind: "assets", ids: rows.map((r) => r.id) });
  return { trace, output: { count: rows.length, rows } };
}

async function prepareBulk(input: unknown, ctx: ExtensionContext, trace: ChatTrace): Promise<ExtensionResponse> {
  const { ids, changes } = BulkAssetInput.parse(input);
  const scope = { company_id: ctx.session.companyId };
  const assets = await db.tai_san.findMany({
    where: { ...scope, id: { in: ids } },
    select: assetSelection,
    orderBy: { id: "asc" },
  });
  if (assets.length !== new Set(ids).size) throw new AssetError("Một số tài sản đã thay đổi hoặc ngoài phạm vi.");
  const [loc, dept, employee] = await Promise.all([
    changes.locationId
      ? db.vi_tri.findFirstOrThrow({
          where: { ...scope, id: changes.locationId, dang_su_dung: true },
          select: { ten_vi_tri: true },
        })
      : null,
    changes.departmentId
      ? db.phong_ban.findFirstOrThrow({
          where: { ...scope, id: changes.departmentId },
          select: { ten_phong_ban: true },
        })
      : null,
    changes.employeeId
      ? db.nhan_su.findFirstOrThrow({
          where: { ...scope, id: changes.employeeId, tinh_trang_lam_viec: "ACTIVE" },
          select: { ho_ten: true },
        })
      : null,
  ]);
  const targets = { locationId: loc?.ten_vi_tri, departmentId: dept?.ten_phong_ban, employeeId: employee?.ho_ten };
  const rows = assets
    .map((asset) => {
      const old = assetFormValues(serializeAsset(asset));
      const next = SaveAssetSchema.parse({ ...old, ...changes });
      const names = {
        locationId: asset.vi_tri?.ten_vi_tri,
        departmentId: asset.phong_quan_ly?.ten_phong_ban,
        employeeId: asset.nguoi_su_dung?.ho_ten,
      };
      const diff = (Object.keys(changes) as (keyof typeof changes)[])
        .filter((key) => next[key] !== old[key])
        .map((key) => ({
          field: assetFieldLabels[key],
          before: display(key in names ? names[key as keyof typeof names] : old[key], key),
          after: display(key in targets ? targets[key as keyof typeof targets] : next[key], key),
        }));
      return {
        id: asset.id,
        name: `${asset.ma_tai_san} · ${asset.ten_tai_san}`,
        version: asset.updated_at.toISOString(),
        changes: diff,
      };
    })
    .filter((row) => row.changes.length);
  trace.references.push({ kind: "assets", ids: assets.map((a) => a.id) });
  if (!rows.length) return { trace, output: { message: "Các tài sản đã có đúng giá trị được yêu cầu." } };
  return {
    trace,
    output: { count: rows.length },
    card: { domain: "assets", title: `Cập nhật ${rows.length} tài sản`, data: { action: "bulk", rows, changes } },
  };
}

async function category(
  name: string,
  input: unknown,
  ctx: ExtensionContext,
  trace: ChatTrace,
): Promise<ExtensionResponse> {
  const args = categoryChanges.parse(input),
    asset = name === "prepare_asset_category";
  const where = { company_id: ctx.session.companyId, id: args.id };
  if ((asset && args.kind !== undefined) || (!asset && args.defaultDepreciationMonths !== undefined))
    throw new AssetError("Trường thay đổi không thuộc danh mục này.");
  const old = args.id
    ? asset
      ? await db.loai_tai_san.findFirstOrThrow({ where })
      : await db.loai_vat_tu.findFirstOrThrow({ where })
    : null;
  const before = old
    ? {
        code: old.ma_loai,
        name: old.ten_loai,
        description: old.mo_ta ?? "",
        active: old.dang_su_dung,
        ...("hang_muc" in old ? { kind: old.hang_muc } : { defaultDepreciationMonths: old.khau_hao_mac_dinh_thang }),
      }
    : {};
  const values = {
    ...{ active: true, description: "" },
    ...before,
    ...args,
    ...(old && { version: old.updated_at.toISOString() }),
  };
  const validated = asset ? SaveAssetCategorySchema.parse(values) : InventoryCategorySchema.parse(values);
  if (asset && old && old.ma_loai !== validated.code) throw new AssetError("Mã loại tài sản không thể thay đổi.");
  const diffs = Object.entries(validated)
    .filter(([k, v]) => k in categoryLabels && display(before[k as keyof typeof before], k) !== display(v, k))
    .map(([k, v]) => ({
      field: categoryLabels[k],
      before: display(before[k as keyof typeof before], k),
      after: display(v, k),
    }));
  if (old) trace.references.push({ kind: asset ? "categories" : "inventoryCategories", ids: [old.id] });
  if (!diffs.length) return { trace, output: { message: "Danh mục đã có thông tin này." } };
  return {
    trace,
    output: { name: validated.name },
    card: {
      domain: "assets",
      title: `${old ? "Cập nhật" : "Tạo"} loại ${asset ? "tài sản" : "vật tư"} · ${validated.name}`,
      data: { action: asset ? "assetCategory" : "inventoryCategory", values: validated, diffs },
    },
  };
}

async function spatial(
  name: string,
  input: unknown,
  ctx: ExtensionContext,
  trace: ChatTrace,
): Promise<ExtensionResponse> {
  const args = z
    .object({ roomKey: z.string().min(1).max(80).optional() })
    .passthrough()
    .parse(input);
  const company_id = ctx.session.companyId;
  const [mapping, locations] = await Promise.all([
    readBuildingMapping(company_id, db),
    db.vi_tri.findMany({ where: { company_id } }),
  ]);
  const rooms = resolveBuilding(mapping, locations)?.rooms ?? [];
  if (!args.roomKey && name === "lookup_office_rooms")
    return {
      trace,
      output: { rooms: rooms.map((r) => ({ roomKey: r.key, name: r.name, status: r.state, locationId: r.row?.id })) },
    };
  const room = rooms.find((r) => r.key === args.roomKey);
  const shape = BUILDING_ROOMS.find((r) => r.key === room?.key);
  if (!room || !shape || !isManageableSpace(shape)) throw new AssetError("Chọn một phòng có mặt bằng.");
  if (room.state === "unlinked") {
    if (!hasPermission(ctx.session, "LOCATIONS", "MANAGE"))
      return { trace, output: { name: room.name, status: room.state } };
    const choices = roomLinkOptions(mapping, locations, room.key);
    if (name === "lookup_office_rooms") return { trace, output: choices };
    if (name !== "prepare_office_room_link")
      throw new AssetError("Cần liên kết phòng với vị trí trước khi đặt vật thể.");
    const values = RoomLinkSchema.parse(input);
    const chosen = choices.rooms.find((r) => r.id === values.locationId);
    if (!chosen) throw new AssetError("Vị trí đã liên kết hoặc không thuộc tầng này.");
    trace.references.push({ kind: "locations", ids: [chosen.id] });
    return {
      trace,
      output: { room: room.name },
      card: {
        domain: "assets",
        title: `Liên kết ${room.name}`,
        data: {
          action: "link",
          values,
          roomKey: room.key,
          diffs: [{ field: "Vị trí ERP", before: "Chưa liên kết", after: chosen.name }],
        },
      },
    };
  }
  if (room.state !== "active" || !room.row) throw new AssetError("Phòng đã ngừng sử dụng.");
  trace.references.push({ kind: "locations", ids: [room.row.id] });
  const direct = isDirectWorkPoint(room.row.loai_vi_tri);
  const parentId = direct ? room.row.parent_id! : room.row.id;
  const objects = await db.vat_the_3d.findMany({
    where: {
      company_id,
      phong_id: parentId,
      ...(direct && { vi_tri_id: room.row.id }),
      vi_tri: { parent_id: parentId, dang_su_dung: true },
    },
    include: { vi_tri: true },
  });
  const candidates = locations.filter(
    (l) =>
      l.dang_su_dung &&
      l.parent_id === parentId &&
      isDirectWorkPoint(l.loai_vi_tri) &&
      (!direct || l.id === room.row!.id) &&
      !objects.some((o) => o.vi_tri_id === l.id),
  );
  if (name === "lookup_office_rooms")
    return {
      trace,
      output: {
        room: room.name,
        roomId: room.row.id,
        objects: objects.map((o) => ({
          id: o.id,
          name: o.vi_tri.ten_vi_tri,
          kind: o.loai_vat_the,
          model: o.mau_hien_thi,
          x: o.toa_do_x,
          z: o.toa_do_z,
          angle: o.goc_xoay,
        })),
        locations: candidates.map((l) => ({ id: l.id, name: l.ten_vi_tri, type: l.loai_vi_tri })),
        outline: shape.outline,
      },
    };
  if (name !== "prepare_office_placement") throw new AssetError("Phòng đã có liên kết.");
  const old = args.id != null ? objects.find((o) => o.id === id.parse(args.id)) : undefined;
  if (args.id != null && !old) throw new AssetError("Vật thể không còn trong phòng.");
  const location = old?.vi_tri ?? candidates.find((l) => l.id === args.locationId);
  if ((args.locationId != null && args.locationId !== location?.id) || (direct && !location))
    throw new AssetError("Vị trí không thuộc khu vực đã chọn.");
  const values = PlacementSchema.parse({
    ...args,
    roomId: room.row.id,
    ...(old && { version: old.updated_at.toISOString() }),
    ...(location && { locationId: location.id, locationVersion: location.updated_at.toISOString() }),
  });
  const points = objects
    .filter((o) => o.id !== old?.id)
    .map((o) => ({
      kind: o.loai_vat_the as PlacementShape["kind"],
      x: o.toa_do_x,
      z: o.toa_do_z,
      width: o.chieu_rong,
      depth: o.chieu_sau,
      angle: o.goc_xoay as PlacementShape["angle"],
    }));
  if (location && location.loai_vi_tri !== (values.kind === "BAN" ? "CHO_NGOI" : "DIEM_DAT_THIET_BI"))
    throw new AssetError("Loại vị trí đã chọn không phù hợp với vật thể.");
  if (old && old.loai_vat_the !== values.kind) throw new AssetError("Chỉ có thể thay đổi cách bố trí của vật thể này.");
  const model = values.model ?? old?.mau_hien_thi ?? "MAC_DINH";
  const sameModel = model === old?.mau_hien_thi;
  const [width, depth] = placementSize({
    ...values,
    model: model as PlacementShape["model"],
    width: old ? (sameModel ? old.chieu_rong : undefined) : values.width,
    depth: old ? (sameModel ? old.chieu_sau : undefined) : values.depth,
  });
  const error = placementError(room.key, { ...values, width, depth }, points);
  if (error) throw new AssetError(error);
  return {
    trace,
    output: { room: room.name },
    card: {
      domain: "assets",
      title: `Bố trí ${values.name} · ${room.name}`,
      data: {
        action: "placement",
        values,
        roomKey: room.key,
        points,
        footprint: { x: values.x, z: values.z, width, depth, angle: values.angle },
        diffs: [
          { field: "Tên vị trí", before: display(location?.ten_vi_tri), after: values.name },
          { field: "Vật thể", before: old ? placementLabel(old.loai_vat_the, old.mau_hien_thi) : "Chưa đặt", after: placementLabel(values.kind, model) },
          { field: "Kích thước (m)", before: old ? `${old.chieu_rong} × ${old.chieu_sau}` : "—", after: `${width} × ${depth}` },
          {
            field: "Tọa độ X, Z (m) và góc xoay",
            before: old ? `${old.toa_do_x}, ${old.toa_do_z} · ${old.goc_xoay}°` : "Chưa đặt",
            after: `${values.x}, ${values.z} · ${values.angle}°`,
          },
        ],
      },
    },
  };
}

function placementLabel(kind: string, model: string) {
  if (model === "QUAY_LE_TAN") return "Quầy lễ tân";
  if (model === "BAN_TONG_GIAM_DOC") return "Bàn Tổng giám đốc";
  return kind === "BAN" ? "Bàn làm việc" : "Điểm đặt thiết bị";
}

export async function execute(name: string, input: unknown, ctx: ExtensionContext): Promise<ExtensionResponse> {
  if (!canUse(ctx.session, ctx.job, name)) throw new AssetError("Bạn chưa có quyền thực hiện thao tác này.");
  const trace: ChatTrace = { tool: name, filters: {}, references: [] };
  try {
    if (name === "inspect_assets") return await inspectAssets(input, ctx, trace);
    if (name === "prepare_bulk_asset_update") return await prepareBulk(input, ctx, trace);
    if (name.endsWith("_category")) return await category(name, input, ctx, trace);
    if (name.includes("office_")) return await spatial(name, input, ctx, trace);
    const { id } = byId.parse(input);
    if (name === "prepare_location_delete") {
      const p = await getLocationDeletionPreview(id);
      if (!p.success) return { trace, output: { error: p.message } };
      trace.references.push({ kind: "locations", ids: [id] });
      if (p.people.length) trace.filters.includesAssignedPeople = true;
      return {
        trace,
        output: { needsConfirmation: true },
        card: {
          domain: "assets",
          title: `Xóa vị trí · ${p.name}`,
          data: {
            action: "deleteLocation",
            values: { id, version: p.version, assignmentVersion: p.assignmentVersion },
            diffs: [
              { field: "Vị trí", before: p.name, after: "Xóa vị trí" },
              ...p.people.map((person) => ({ field: person, before: p.name, after: "Bỏ gán vị trí" })),
            ],
          },
        },
      };
    }
    const asset = name === "get_asset_history";
    const history = asset ? await getAssetHistory(id) : await getLocationHistory(id);
    if (!history.success) return { trace, output: { error: history.message } };
    if (asset) trace.references.push({ kind: "assets", ids: [id] });
    return {
      trace,
      output: {
        events: history.rows.map((r) => ({
          date: r.created_at,
          action: r.hanh_dong,
          actor: r.ho_ten,
          description: r.mo_ta,
        })),
      },
    };
  } catch (e) {
    if (e instanceof z.ZodError) throw e;
    const message =
      e instanceof AssetError || e instanceof RoomLinkError
        ? e.message
        : e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025"
          ? "Không tìm thấy dữ liệu hợp lệ trong công ty."
          : "Chưa đọc được dữ liệu.";
    return { trace, output: { error: message } };
  }
}

export async function assertAccess(_tx: Prisma.TransactionClient, current: SessionUser, trace: ChatTrace) {
  if (
    !canUse(current, "GENERAL", trace.tool) ||
    (trace.filters.includesAssignedPeople && !hasPermission(current, "HR", "MANAGE"))
  )
    throw new AssetError("Quyền truy cập dữ liệu tài sản, vật tư hoặc vị trí đã thay đổi.");
}
