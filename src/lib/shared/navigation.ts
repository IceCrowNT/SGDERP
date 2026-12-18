export type PageSearchParams = Record<string, string | string[] | undefined>;

export function isPositiveId(value: string) {
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
}
