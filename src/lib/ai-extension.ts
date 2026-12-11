import type { Prisma } from "@prisma/client";
import { z } from "zod";
import type { SessionUser } from "./auth";
import type { AiJob } from "./validations/ai-governance";
import type { ChatTrace } from "./ai-chat";

const json: z.ZodType<Prisma.InputJsonValue | null> = z.lazy(() =>
  z.union([z.null(), z.boolean(), z.number().finite(), z.string(), z.array(json), z.record(json)]),
);
export const ExtensionCardSchema = z
  .object({
    domain: z.enum(["payment", "desk", "library", "admin", "assets"]),
    title: z.string().trim().min(1).max(255),
    data: z.record(json),
  })
  .strict();
export type ExtensionCard = z.infer<typeof ExtensionCardSchema>;
export const ExtensionResultSchema = z
  .object({
    id: z.number().int().positive().optional(),
    itemId: z.number().int().positive().optional(),
    selectedIds: z.array(z.number().int().positive()).max(100).optional(),
    message: z.string().min(1).max(500),
  })
  .strict();
export type ExtensionContext = {
  session: SessionUser;
  job: AiJob;
  conversationId: number;
  requestId: string;
  attachmentIds: number[];
};
export type ExtensionResponse = { output: unknown; trace: ChatTrace; card?: ExtensionCard };
export type ExtensionPanelProps = {
  card: ExtensionCard;
  conversationId: number;
  requestId: string;
  disabled: boolean;
  onConfirmed?: (result: z.infer<typeof ExtensionResultSchema>) => void;
  onBusy: (busy: boolean) => void;
  result?: z.infer<typeof ExtensionResultSchema>;
};
