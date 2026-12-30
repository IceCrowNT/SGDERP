import assert from "node:assert/strict";
import test from "node:test";
import { parallelDiagram } from "../helpers/workflow-parallel";
import { workflowProgressCalculator, workflowProgressCache } from "../../src/lib/workflow-progress";
import { contractDeskProgress } from "../../src/lib/contract-desk-progress";
import { paymentProgress, taskProgress, planProgress } from "../../src/lib/desk-progress";
import { stepProgress } from "../../src/lib/shared/step-progress";

const states = (...values: string[]) => values.map((trang_thai, i) => ({ trang_thai, buoc_mau: { thu_tu: i + 1 } }));
const done = "COMPLETED", waiting = "PENDING";

test("Sáu bước nghiệp vụ, nhiều nhánh, không đếm các nút kỹ thuật", () => {
  const calculate = workflowProgressCalculator(parallelDiagram());
  assert.deepEqual(calculate(states(waiting)), { done: 0, total: 6, percent: 0 });
  assert.deepEqual(calculate(states(done, waiting, "WAITING", waiting, waiting)), { done: 1, total: 6, percent: 17 });
  assert.deepEqual(calculate(states(done, done, waiting, done, waiting)), { done: 3, total: 6, percent: 50 });
  assert.deepEqual(calculate(states(done, done, "APPROVED", done, done, waiting)), { done: 5, total: 6, percent: 83 });
});

test("Trả trong một nhánh giữ nhánh bên cạnh. Trả về trước điểm tách bỏ cả lượt cũ", () => {
  const calculate = workflowProgressCalculator(parallelDiagram());
  assert.deepEqual(calculate(states(done, waiting, done, done, "BLOCKED", done)), { done: 2, total: 6, percent: 33 });
  assert.equal(calculate(states(waiting, done, "APPROVED", done, done, done))?.percent, 0);
  assert.equal(calculate(states(done, waiting, "APPROVED", waiting, waiting, done))?.done, 1);
  assert.equal(calculate(states(done, done, waiting, done, waiting, done))?.done, 3);
});

test("Hai lựa chọn thay thế không tự cộng thành hai nhánh song song", () => {
  const diagram = parallelDiagram();
  diagram.edges.push({ id: "fast", from: "B", to: "end", label: "Đi thẳng" });
  assert.equal(workflowProgressCalculator(diagram)(states(waiting)), null);
  assert.equal(workflowProgressCalculator({})(states(waiting)), null);
  assert.equal(workflowProgressCalculator(null)(states("APPROVED", waiting, "WAITING"))?.percent, 33);
});

test("Kết thúc thành công mới đạt 100%, hủy hoặc từ chối thì ẩn tiến độ", () => {
  const calculate = workflowProgressCache();
  const record = { mau_quy_trinh_id: 3, mau: { so_do: parallelDiagram() }, danh_sach_buoc: states(done, done, "APPROVED", done, done, done) };
  assert.equal(calculate({ ...record, trang_thai: done })?.percent, 100);
  for (const trang_thai of ["CANCELLED", "REJECTED", "DRAFT"]) assert.equal(calculate({ ...record, trang_thai }), null);
  assert.equal(stepProgress(399, 400)?.percent, 99);
  assert.equal(stepProgress(0, 0), null);
});

test("Báo xong, trả bổ sung và nghiệm thu theo đúng chế độ của phiếu", () => {
  assert.equal(taskProgress("CHO_NHAN", "NGUOI_YEU_CAU")?.percent, 25);
  assert.equal(taskProgress("CHO_NGHIEM_THU", "NGUOI_YEU_CAU")?.percent, 75);
  assert.equal(taskProgress("CAN_BO_SUNG", "NGUOI_YEU_CAU")?.percent, 50);
  assert.equal(taskProgress("HOAN_THANH", "NGUOI_YEU_CAU")?.percent, 100);
  assert.equal(taskProgress("DANG_THUC_HIEN", "KHONG_CAN")?.percent, 67);
  assert.equal(taskProgress("TU_CHOI", "NGUOI_YEU_CAU"), null);
  assert.equal(taskProgress("DA_HUY", "NGUOI_YEU_CAU"), null);
  assert.equal(planProgress("DANG_THUC_HIEN")?.percent, 50);
});

test("ĐNTT bị trả về người lập và chữ ký ở vòng cũ", () => {
  assert.equal(paymentProgress("BO_SUNG", 1, [])?.percent, 0);
  assert.equal(paymentProgress("TRUONG_PHONG", 2, [])?.percent, 17);
  assert.equal(paymentProgress("GIAM_DOC", 2, [{ lan_trinh: 1 }])?.percent, 80);
  assert.equal(paymentProgress("GIAM_DOC", 2, [{ lan_trinh: 2 }])?.percent, 83);
  assert.equal(paymentProgress("DA_DUYET", 2, [])?.percent, 100);
  assert.equal(paymentProgress("CHO_KIEM_TRA", 2, []), null);
});

test("Hợp đồng chỉ đếm các vai trò đã thông qua đúng bản và đợt", () => {
  const vote = { buoc: "DUYET_DONG_THOI", vai_tro: "PHAP_CHE", dot_xu_ly: 3, phien_ban: { so_phien_ban: 2 },
    quyet_dinh: "DONG_Y", pham_vi_tham_dinh_lai: null };
  const contract = { trang_thai: "DUYET_DONG_THOI", luong_duyet_noi_bo: "THONG_THUONG", dot_xu_ly: 3, so_phien_ban_hien_tai: 2,
    danh_sach_luot_xu_ly: [vote, vote, { ...vote, vai_tro: "TRUONG_PHONG", quyet_dinh: "TU_DUYET" },
      { ...vote, vai_tro: "KE_TOAN_TRUONG", dot_xu_ly: 2 },
      { ...vote, vai_tro: "TRUONG_PHONG_KE_TOAN", phien_ban: { so_phien_ban: 1 } }] };
  assert.deepEqual(contractDeskProgress(contract), { done: 8, total: 13, percent: 62 });
  assert.equal(contractDeskProgress({ ...contract, trang_thai: "THUONG_THAO" })?.done, 5);
  assert.equal(contractDeskProgress({ ...contract, trang_thai: "BO_SUNG" })?.done, 0);
  assert.equal(contractDeskProgress({ ...contract, trang_thai: "DA_DUNG" }), null);
  assert.equal(contractDeskProgress({ ...contract, trang_thai: "HOAN_THANH" })?.percent, 100);
  assert.equal(contractDeskProgress({ ...contract, trang_thai: "CHO_DUYET_BQLDA", luong_duyet_noi_bo: "QUA_BQLDA" })?.total, 14);
});
