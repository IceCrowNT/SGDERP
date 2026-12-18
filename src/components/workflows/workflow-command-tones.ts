import type { ButtonTone } from "@/components/ui/button";
import type { WorkflowCommandInput } from "@/lib/validations/workflow";

export const workflowCommandTones = {
  SUBMIT: "info", APPROVE: "positive", REJECT: "danger", COMPLETE: "positive",
  REASSIGN: "info", CANCEL: "danger", FOLLOW_EDGE: "neutral", SAVE_STEP_DRAFT: "neutral",
} satisfies Record<WorkflowCommandInput["command"], ButtonTone>;
