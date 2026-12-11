// The key stays the same when a designer renames the field or publishes a new revision.
export const REQUESTED_MONTH_KEY = "thang_de_nghi_cap";
export const ISO_WORKFLOW_MONTH = /^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/;

export function requestedWorkflowMonth(answers: unknown): string | null {
  if (!answers || typeof answers !== "object" || !(REQUESTED_MONTH_KEY in answers)) return null;
  const value = answers[REQUESTED_MONTH_KEY];
  if (typeof value !== "string") return null;
  if (ISO_WORKFLOW_MONTH.test(value)) return value;
  const legacy = /^(0?[1-9]|1[0-2])\/([1-9]\d{3})$/.exec(value);
  return legacy ? `${legacy[2]}-${legacy[1].padStart(2, "0")}` : null;
}
