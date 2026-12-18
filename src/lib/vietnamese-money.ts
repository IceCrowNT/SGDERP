const digits = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
const scales = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ"];

function readGroup(value: number, full: boolean) {
  const hundreds = Math.floor(value / 100);
  const tens = Math.floor(value / 10) % 10;
  const units = value % 10;
  const words: string[] = [];
  if (hundreds || full) words.push(digits[hundreds], "trăm");
  if (tens >= 2) words.push(digits[tens], "mươi");
  else if (tens === 1) words.push("mười");
  else if (units && (full || hundreds)) words.push("linh");
  if (units === 1 && tens >= 2) words.push("mốt");
  else if (units === 5 && tens) words.push("lăm");
  else if (units) words.push(digits[units]);
  return words.join(" ");
}

export function vietnameseDongWords(amount: number): string {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError("Số tiền ngoài phạm vi của phiếu.");
  if (amount === 0) return "Không đồng";
  const groups: number[] = [];
  for (let value = amount; value; value = Math.floor(value / 1000)) groups.push(value % 1000);
  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    if (!groups[i]) continue;
    words.push(readGroup(groups[i], words.length > 0));
    if (scales[i]) words.push(scales[i]);
  }
  const phrase = words.join(" ");
  return phrase[0].toUpperCase() + phrase.slice(1) + " đồng";
}

export function displayVnd(value: string | null | undefined): string {
  return value !== null && value !== undefined && /^\d+$/.test(value)
    ? `${BigInt(value).toLocaleString("vi-VN")} ₫` : "Chưa xác định";
}
