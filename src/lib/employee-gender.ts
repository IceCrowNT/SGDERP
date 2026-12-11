export const EMPLOYEE_GENDER_LABELS = {
  NAM: "Nam",
  NU: "Nữ",
} as const;

export function employeeGenderLabel(value: string | null | undefined) {
  return value === "NAM" || value === "NU"
    ? EMPLOYEE_GENDER_LABELS[value]
    : "Chưa cập nhật";
}
