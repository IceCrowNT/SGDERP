import { finalRoleLabels, rolesInScope } from "./contract";
import { stepProgress } from "./shared/step-progress";

type Contract = {
  trang_thai: string; luong_duyet_noi_bo: string | null; dot_xu_ly: number; so_phien_ban_hien_tai: number;
  danh_sach_luot_xu_ly: {
    buoc: string; vai_tro: string; dot_xu_ly: number; quyet_dinh: string | null;
    pham_vi_tham_dinh_lai: string | null; phien_ban: { so_phien_ban: number };
  }[];
};

export function contractDeskProgress(h: Contract) {
  const status = h.trang_thai;
  const turns = h.danh_sach_luot_xu_ly;
  const internal = h.luong_duyet_noi_bo === "QUA_BQLDA" ? ["CHO_DUYET_KHDT", "CHO_DUYET_BQLDA"]
    : turns.some(t => t.buoc === "CHO_TRUONG_BO_PHAN") || status === "CHO_TRUONG_BO_PHAN"
      ? ["CHO_TRUONG_BO_PHAN", "CHO_TRUONG_PHONG"] : ["CHO_TRUONG_PHONG"];
  // Bổ sung quay lại khâu lập. Xác nhận lại vẫn thuộc bước kiểm tra trước khi lưu.
  const stages = ["BO_SUNG", ...internal, "THAM_DINH_PHAP_CHE", "KE_TOAN_TRUONG", "TRUONG_PHONG_KE_TOAN", "THUONG_THAO"];
  const archive = ["CHO_KY_NHAY", "CHO_BAN_QUET", "CHO_LUU_TRU"];
  const final = Object.keys(finalRoleLabels);
  const total = stages.length + final.length + archive.length;
  if (status === "HOAN_THANH") return stepProgress(total, total);
  const after = archive.indexOf(status === "CHO_XAC_NHAN_LAI" ? "CHO_LUU_TRU" : status);
  if (after >= 0) return stepProgress(stages.length + final.length + after, total);
  if (status !== "DUYET_DONG_THOI" && status !== "THAM_DINH_LAI") return stepProgress(stages.indexOf(status), total);

  // Nhiều người cùng nhận một vai trò chỉ được tính một lần, đúng bản và đợt đang xử lý.
  const current = turns.filter(t => t.buoc === status && t.dot_xu_ly === h.dot_xu_ly &&
    t.phien_ban.so_phien_ban === h.so_phien_ban_hien_tai);
  const approved = new Set(current.filter(t => t.quyet_dinh === "DONG_Y" || t.quyet_dinh === "TU_DUYET").map(t => t.vai_tro));
  if (status === "THAM_DINH_LAI") {
    const scope = current[0]?.pham_vi_tham_dinh_lai;
    if (scope !== "PHAP_CHE" && scope !== "KE_TOAN" && scope !== "CA_HAI") return null;
    const roles = rolesInScope(scope);
    // Thẩm định lại là một vòng bổ sung trước khi chốt thương thảo.
    return stepProgress(stages.length - 1 + roles.filter(r => approved.has(r)).length, total + roles.length);
  }
  return stepProgress(stages.length + final.filter(r => approved.has(r)).length, total);
}
