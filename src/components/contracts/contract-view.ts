export function detailHref(id: number, backHref: string) {
  return `/contracts/${id}` + (backHref === "/contracts" ? "" : `?back=${encodeURIComponent(backHref)}`);
}

const day = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh",
});
const clock = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh",
});

export function formatContractDate(iso: string, withTime = false) {
  const date = new Date(iso);
  return withTime ? `${day.format(date)} · ${clock.format(date)}` : day.format(date);
}

// Giữ nguyên từng chữ số ngay cả khi phần nguyên vượt giới hạn an toàn của Number.
export function formatAmount(amount: string) {
  const [whole, fraction] = amount.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (fraction ? `,${fraction}` : "");
}
