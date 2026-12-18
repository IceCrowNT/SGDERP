import type { ContractComment } from "@/lib/contract";

// Người kiêm nhiệm có thể góp ý ở nhiều lượt. Màu bám theo vai trò tại lúc góp ý.
export function commentTone(comment: Pick<ContractComment, "roleCode">) {
  switch (comment.roleCode) {
    case "KE_TOAN_TRUONG":
    case "TRUONG_PHONG_KE_TOAN":
    case "KE_TOAN": return "info";
    case "PHAP_CHE": return "warning";
    default: return "neutral";
  }
}

export function undoLabel(comment: ContractComment) {
  const count = comment.suggestion?.batchSize ?? 1;
  return count > 1 ? "Hoàn tác " + count + " mục" : "Hoàn tác";
}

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
