import { z } from "zod";
import type { SessionUser } from "./auth";
import type { AiJob } from "./validations/ai-governance";
import { documentAreas } from "./document-library";

export const libraryActions = [
  "save",
  "folder",
  "rename",
  "copy",
  "move",
  "remove",
  "restore",
] as const;
export type LibraryAction = (typeof libraryActions)[number];
export const libraryLabels: Record<LibraryAction, string> = {
  save: "Lưu vào thư viện",
  folder: "Tạo thư mục",
  rename: "Đổi tên tài liệu",
  copy: "Tạo bản sao",
  move: "Chuyển thư mục",
  remove: "Gỡ tài liệu",
  restore: "Khôi phục tài liệu",
};
const id = z.number().int().min(1).max(2147483647);
export const libraryOperation = z
  .object({
    action: z.enum(libraryActions),
    documentId: id.optional(),
    fileId: id.optional(),
    name: z.string().trim().min(1).max(255).optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.action === "save"
        ? !!v.fileId && !v.documentId
        : v.action === "folder"
          ? !v.documentId && !v.fileId
          : !!v.documentId && !v.fileId,
    "Chọn đúng tài liệu nguồn.",
  );
export const trashSearch = z
  .object({
    search: z.string().trim().max(120).default(""),
    page: z.number().int().min(1).max(10000).default(1),
  })
  .strict();
export const tools = [
  {
    type: "function",
    name: "prepare_library_operation",
    description:
      "Mở bản xác nhận lưu tệp kết quả của chat vào thư viện, tạo thư mục hoặc đổi tên, sao chép, chuyển thư mục, gỡ hay khôi phục tài liệu. Với save dùng fileId của tệp trợ lý đã tạo trong cuộc chat; với tài liệu thư viện dùng documentId tra được. Người dùng chọn nơi lưu và xác nhận.",
    strict: false,
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["action"],
      properties: {
        action: { type: "string", enum: libraryActions },
        documentId: { type: "integer" },
        fileId: { type: "integer" },
        name: { type: "string", maxLength: 255 },
      },
    },
  },
  {
    type: "function",
    name: "search_removed_library_documents",
    description: "Tìm tài liệu đã gỡ mà tài khoản có quyền khôi phục.",
    strict: false,
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        search: { type: "string" },
        page: { type: "integer", minimum: 1 },
      },
    },
  },
];
export function canUse(session: SessionUser, job: AiJob, name: string) {
  const areas = documentAreas(session);
  if (name === "search_removed_library_documents")
    return areas.some((area) => area.remove);
  return (
    name === "prepare_library_operation" &&
    job !== "LOOKUP" &&
    areas.some((area) => area.write)
  );
}
