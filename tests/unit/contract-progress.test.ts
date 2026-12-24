import assert from "node:assert/strict";
import test from "node:test";
import { changeRequest, getContractProgress, inactiveContractStep, nextReassessmentRole } from "../../src/components/contracts/contract-progress";
import { finalRoleLabels, type ContractDetailData, type ContractPhase4, type ContractScope } from "../../src/lib/contract";

type Turn = ContractDetailData["history"][number];
const timestamp = "2026-12-18T08:04:00.000Z";
const base = {
  author: "Người lập", version: 2, round: 4, levelOneVersion: null, history: [], assignees: [],
};
function turn(stepCode: string, outcomeCode: string, overrides: Partial<Turn> = {}): Turn {
  return {
    id: 1, version: 2, round: 4, step: stepCode, stepCode, role: "Người duyệt", outcome: outcomeCode,
    outcomeCode, actor: "Người kết luận", recipient: "Người nhận", reason: "",
    createdAt: timestamp, endedAt: timestamp, ...overrides,
  };
}

test("Nháp không có số bản, mốc chốt hoặc người duyệt giả định", () => {
  const progress = getContractProgress({ ...base, status: "NHAP", version: 0, round: 0 });
  assert.equal(progress.start.state, "active");
  assert.equal(progress.current.detail, base.author);
  assert.equal(progress.internal.state, "pending");
  assert.equal(progress.locked, false);
  assert.equal(progress.approvedCount, 0);
  assert.equal(progress.negotiation.state, "pending");
});

test("HĐ-23 · Chỉ nháp đã cất và hồ sơ đã dừng chuyển sang lịch sử, không lẫn hủy khi lưu trữ", () => {
  assert.deepEqual(inactiveContractStep({status: "DA_CAT", history: []}), {title: "Bản nháp đã cất"});
  for (const status of ["NHAP", "BO_SUNG", "DUYET_DONG_THOI", "DA_HUY", "HOAN_THANH"] as const) {
    assert.equal(inactiveContractStep({status, history: []}), undefined);
  }
});

test("HĐ-23 · Khi dừng ở 3/4, chỉ hiển thị người dừng, thời điểm và lý do của quyết định dừng", () => {
  const history = [
    turn("DUYET_DONG_THOI", "KET_THUC_LUOT", {actor: "", recipient: "Kế toán trưởng"}),
    turn("DA_DUNG", "DUNG_HO_SO", {actor: "Người lập", reason: "Đối tác rút đề nghị"}),
    ...["TRUONG_PHONG", "PHAP_CHE", "TRUONG_PHONG_KE_TOAN"].map(roleCode =>
      turn("DUYET_DONG_THOI", "DONG_Y", {roleCode})),
  ];
  assert.deepEqual(inactiveContractStep({status: "DA_DUNG", history}), {
    title: "Hồ sơ đã dừng", actor: "Người lập", time: timestamp, reason: "Đối tác rút đề nghị",
  });
});

test("Duyệt bộ phận chưa kết thúc duyệt nội bộ. Tự duyệt đúng cấp phòng kết thúc duyệt nội bộ", () => {
  const history = [turn("CHO_TRUONG_BO_PHAN", "TU_DUYET")];
  const waiting = getContractProgress({ ...base, status: "CHO_TRUONG_PHONG", history, assignees: ["Chị Lan"] });
  assert.equal(waiting.internal.state, "active");
  assert.equal(waiting.internal.detail, "Chị Lan");
  const done = getContractProgress({ ...base, status: "THAM_DINH_PHAP_CHE",
    history: [turn("CHO_TRUONG_PHONG", "TU_DUYET")], assignees: ["Nhóm Pháp chế"] });
  assert.equal(done.internal.state, "done");
  assert.match(done.internal.detail!, /Tự duyệt/);
  assert.equal(done.reviews[0].detail, "Nhóm Pháp chế");
  assert.equal(done.reviews[0].time, undefined);
});

test("Giao lại, thu hồi và phiếu của bản hoặc đợt khác không tính vào ba kết luận", () => {
  const history = [
    turn("THAM_DINH_PHAP_CHE", "CHO_XU_LY", { actor: "", recipient: "Người được giao", endedAt: null }),
    turn("THAM_DINH_PHAP_CHE", "GIAO_LAI"), turn("THAM_DINH_PHAP_CHE", "THU_HOI"),
    turn("THAM_DINH_PHAP_CHE", "GIAO_VIEC"),
    turn("KE_TOAN_TRUONG", "DONG_Y", { round: 3 }),
    turn("TRUONG_PHONG_KE_TOAN", "DONG_Y", { version: 1 }),
  ];
  const p = getContractProgress({ ...base, status: "THAM_DINH_PHAP_CHE", history, levelOneVersion: 1 });
  assert.equal(p.approvedCount, 0);
  assert.equal(p.assessment.state, "active");
  assert.equal(p.reviews[0].detail, "Người được giao");
  assert.match(p.current.time!, /15:04/);
  assert.equal(p.locked, false);
});

test("Bổ sung xác định đúng người trả và lý do. Trình lại nguyên bản bắt đầu đợt mới", () => {
  const history = [
    turn("KE_TOAN_TRUONG", "TRA_BO_SUNG", { reason: "Lý do cũ", round: 2 }),
    turn("THAM_DINH_PHAP_CHE", "DONG_Y"),
    turn("KE_TOAN_TRUONG", "TRA_BO_SUNG", { role: "Kế toán trưởng", reason: "Cần sửa số tiền" }),
    turn("CHO_TRUONG_PHONG", "DONG_Y"),
  ];
  const p = getContractProgress({ ...base, status: "BO_SUNG", history });
  assert.equal(p.start.state, "active");
  assert.equal(p.current.detail, base.author);
  assert.equal(p.internal.state, "done");
  assert.equal(p.approvedCount, 1);
  assert.equal(p.reviews[1].state, "returned");
  assert.equal(p.assessment.state, "returned");
  assert.equal(p.returnedBy, "Kế toán trưởng · Người kết luận");
  assert.equal(p.reason, "Cần sửa số tiền");
  const next = getContractProgress({ ...base, status: "CHO_TRUONG_PHONG", round: 5, history });
  assert.equal(next.internal.state, "active");
  assert.equal(next.reason, undefined);
  assert.equal(next.approvedCount, 0);
});

test("Hai vai trò Kế toán của cùng một người tính riêng, không đếm hai lần cùng mã bước", () => {
  const history = [
    turn("THUONG_THAO", "CHO_XU_LY", { endedAt: null, actor: "", recipient: base.author }),
    turn("TRUONG_PHONG_KE_TOAN", "DONG_Y"), turn("KE_TOAN_TRUONG", "DONG_Y"),
    turn("THAM_DINH_PHAP_CHE", "DONG_Y", { actor: "Chuyên viên" }),
    turn("THAM_DINH_PHAP_CHE", "DONG_Y", { actor: "Chuyên viên" }),
    turn("CHO_TRUONG_PHONG", "DONG_Y"),
  ];
  const p = getContractProgress({ ...base, status: "THUONG_THAO", levelOneVersion: 2, history });
  assert.equal(p.approvedCount, 3);
  assert.deepEqual(p.reviews.map(step => step.detail), ["Chuyên viên", "Người kết luận", "Người kết luận"]);
  assert.equal(p.locked, true);
  assert.equal(p.negotiation.state, "active");
  assert.equal(p.negotiation.detail, base.author);
  assert.match(p.negotiation.time!, /15:04/);
  assert.ok([p.repeat, p.approval, p.sign, p.paper, p.digital, p.archive].every(node => node.state === "pending"));
});

const phase4: ContractPhase4 = { changed: false, required: false, scope: null, finalIssue: null, turns: [] };
const negotiated = { ...base, status: "THUONG_THAO" as const, levelOneVersion: 1, phase4 };
const reassessed = (roleCode: string, scope: ContractScope, overrides: Partial<Turn> = {}) =>
  turn("THAM_DINH_LAI", "DONG_Y", { roleCode, scope, ...overrides });

test("Thẩm định lại hiển thị đúng cấp đang xử lý và người nhận tiếp theo của từng phạm vi", () => {
  const routes = {
    CA_HAI: ["PHAP_CHE", "KE_TOAN_TRUONG", "TRUONG_PHONG_KE_TOAN"],
    PHAP_CHE: ["PHAP_CHE"],
    KE_TOAN: ["KE_TOAN_TRUONG", "TRUONG_PHONG_KE_TOAN"],
  } as const;
  for (const scope of Object.keys(routes) as ContractScope[]) {
    const roles = routes[scope];
    for (const [i, current] of roles.entries()) {
      const turns: ContractPhase4["turns"] = roles.slice(0, i + 1).map((role, id) => ({
        role, id, label: finalRoleLabels[role], name: "Người nhận", mine: id === i, state: id === i ? "pending" : "approved",
      }));
      const phase = { ...phase4, scope, turns };
      const progress = getContractProgress({ ...negotiated, status: "THAM_DINH_LAI", phase4: phase });
      assert.equal(progress.repeat.detail, finalRoleLabels[current]);
      assert.equal(nextReassessmentRole(phase, turns[i]), i + 1 < roles.length ? finalRoleLabels[roles[i + 1]] : undefined);
    }
  }
});

test("Thương thảo V2 vẫn hiển thị người duyệt và ba kết luận của đúng đợt duyệt thẩm định trên V1", () => {
  const lock = { version: 1, round: 2 };
  const history = [
    reassessed("PHAP_CHE", "PHAP_CHE", { actor: "Pháp chế mới" }),
    turn("TRUONG_PHONG_KE_TOAN", "DONG_Y", { ...lock, actor: "Mai" }),
    turn("KE_TOAN_TRUONG", "DONG_Y", { ...lock, actor: "Hoa" }),
    turn("THAM_DINH_PHAP_CHE", "DONG_Y", { ...lock, actor: "Bình" }),
    turn("CHO_TRUONG_PHONG", "DONG_Y", { ...lock, actor: "Trung" }),
    turn("THAM_DINH_PHAP_CHE", "DONG_Y", { version: 1, round: 1, actor: "Đợt cũ" }),
  ];
  const p = getContractProgress({ ...negotiated, history });
  assert.equal(p.lockedVersion, 1);
  assert.equal(p.internal.detail, "Trung");
  assert.deepEqual(p.reviews.map(node => node.detail), ["Bình", "Hoa", "Mai"]);
  assert.equal(p.approvedCount, 3);
  assert.equal(p.repeat.state, "done");
  const changed = getContractProgress({ ...negotiated, history, phase4: { ...phase4, changed: true } });
  assert.equal(changed.mustReassess, true);
  assert.equal(changed.repeat.state, "pending");
});

test("Tự gộp V1 thành V2 và V3 thành V4 giữ đúng tiến độ đến khi lưu trữ", () => {
  const first = { version: 1, round: 1 };
  const history = [
    turn("THUONG_THAO", "GUI_THAM_DINH_LAI", { version: 2, round: 1 }),
    turn("TRUONG_PHONG_KE_TOAN", "DONG_Y", first),
    turn("KE_TOAN_TRUONG", "DONG_Y", first),
    turn("THAM_DINH_PHAP_CHE", "DONG_Y", { ...first, actor: "Bình" }),
    turn("CHO_TRUONG_PHONG", "DONG_Y", first),
  ];
  const v2 = { ...negotiated, levelOneVersion: 2, round: 1, history };
  assert.equal(getContractProgress(v2).approvedCount, 3);
  const v4 = { ...v2, version: 4, round: 3, history: [
    turn("THUONG_THAO", "XAC_NHAN_ON_DINH", { version: 4, round: 2 }),
    ...["TRUONG_PHONG_KE_TOAN", "KE_TOAN_TRUONG", "PHAP_CHE"].map(role =>
      reassessed(role, "CA_HAI", { version: 3, round: 2 })),
    ...history,
  ] };
  for (const status of ["THUONG_THAO", "DUYET_DONG_THOI", "HOAN_THANH"] as const) {
    const p = getContractProgress({ ...v4, status, round: status === "THUONG_THAO" ? 2 : 3 });
    assert.equal(p.internal.state, "done");
    assert.equal(p.approvedCount, 3);
    assert.equal(p.reviews[0].detail, "Bình");
    assert.equal(p.lockedVersion, 2);
    assert.equal(p.repeat.state, "done");
    assert.equal(p.repeat.detail, "Pháp chế và Kế toán · Đợt 2");
  }
});

test("Không lấy phiếu bản trước nếu bàn giao sang bản mới ở đợt khác", () => {
  const p = getContractProgress({ ...negotiated, levelOneVersion: 2, history: [
    turn("THUONG_THAO", "CHO_XU_LY"),
    reassessed("PHAP_CHE", "PHAP_CHE", { version: 1, round: 3 }),
    turn("TRUONG_PHONG_KE_TOAN", "DONG_Y", { version: 1, round: 1 }),
  ] });
  assert.equal(p.approvedCount, 0);
  assert.equal(p.repeat.state, "pending");
});

test("Chỉ hoàn thành thẩm định lại khi đủ các vai trò cùng phạm vi, phiên bản và đợt", () => {
  const progress = (history: Turn[]) => getContractProgress({ ...negotiated, history }).repeat;
  const pc = reassessed("PHAP_CHE", "CA_HAI");
  const chief = reassessed("KE_TOAN_TRUONG", "CA_HAI");
  const accounting = reassessed("TRUONG_PHONG_KE_TOAN", "CA_HAI");
  assert.equal(progress([accounting, chief, pc]).state, "done");
  assert.equal(progress([accounting, chief, pc]).detail, "Pháp chế và Kế toán · Đợt 4");
  assert.equal(progress([accounting, chief, { ...pc, version: 1 }]).state, "pending");
  assert.equal(progress([pc, chief, { ...accounting, round: 3 }]).state, "pending");
  assert.equal(progress([pc, accounting, { ...chief, scope: "KE_TOAN" }]).state, "pending");
  assert.equal(progress([reassessed("PHAP_CHE", "PHAP_CHE")]).state, "done");
  const first = reassessed("KE_TOAN_TRUONG", "KE_TOAN");
  assert.equal(progress([first, first]).state, "pending");
  assert.equal(progress([reassessed("TRUONG_PHONG_KE_TOAN", "KE_TOAN"), first]).state, "done");
});

test("Duyệt đồng thời đếm tự duyệt và hai phiếu Kế toán riêng, đủ 4/4 mới đến ký nháy", () => {
  const turns: ContractPhase4["turns"] = [
    { id: 1, role: "TRUONG_PHONG", label: "Trưởng phòng", name: base.author, mine: false, state: "auto" },
    { id: 2, role: "PHAP_CHE", label: "Pháp chế", name: "Bình", mine: false, state: "approved" },
    { id: 3, role: "KE_TOAN_TRUONG", label: "Kế toán trưởng", name: "Hoa", mine: false, state: "approved" },
    { id: 4, role: "TRUONG_PHONG_KE_TOAN", label: "Trưởng phòng Kế toán", name: "Hoa", mine: true, state: "pending" },
  ];
  const p = getContractProgress({ ...negotiated, status: "DUYET_DONG_THOI", phase4: { ...phase4, turns } });
  assert.deepEqual(p.finalRoles.map(node => node.state), ["done", "done", "done", "active"]);
  assert.deepEqual(p.finalRoles.map(node => node.detail), ["Tự duyệt · Người lập", "Bình", "Hoa", "Hoa"]);
  assert.equal(p.approval.detail, "3/4 đã duyệt");
  assert.equal(p.sign.state, "pending");
  const approved: ContractPhase4 = { ...phase4, turns: turns.map(t => t.mine ? { ...t, mine: false, state: "approved" } : t) };
  const signedOff = getContractProgress({ ...negotiated, status: "CHO_KY_NHAY", phase4: approved });
  assert.equal(signedOff.approval.detail, "4/4 đã duyệt");
  assert.equal(signedOff.approval.state, "done");
  assert.equal(signedOff.sign.state, "active");
  assert.equal(signedOff.digital.label, "Kế toán nhận bản số");
  assert.equal(signedOff.archive.detail, "Kế toán");
  const delivered = getContractProgress({ ...negotiated, status: "CHO_BAN_QUET", phase4: approved,
    assignees: ["Nhóm Kế toán"], history: [turn("CHO_KY_NHAY", "KY_NHAY", { actor: base.author })] });
  assert.equal(delivered.approval.detail, "4/4 đã duyệt");
  assert.equal(delivered.sign.detail, base.author);
  assert.equal(delivered.digital.label, "Đã chuyển bản số đến Kế toán");
  assert.deepEqual([delivered.sign, delivered.digital, delivered.paper, delivered.archive].map(t => t.state),
    ["done", "done", "active", "pending"]);
});

test("Chốt Word sau khi Pháp chế yêu cầu sửa vẫn hiển thị lý do trong cùng đợt", () => {
  const history = [
    turn("THUONG_THAO", "CHOT_THUONG_THAO"),
    turn("THAM_DINH_LAI", "YEU_CAU_SUA", { roleCode: "PHAP_CHE", reason: "Kiểm tra mức phạt" }),
    turn("DUYET_DONG_THOI", "YEU_CAU_SUA", { round: 3, reason: "Yêu cầu cũ" }),
  ];
  const sealed = { ...negotiated, version: 3, phase4: { ...phase4, required: true }, history };
  assert.equal(changeRequest(sealed)?.reason, "Kiểm tra mức phạt");
  assert.equal(getContractProgress(sealed).repeat.state, "returned");
  assert.equal(changeRequest({ ...sealed, round: 5 }), undefined);
});

test("Trả sửa ở 3/4 quay về thương thảo, không dùng lại kết quả thẩm định hay phiếu đã duyệt", () => {
  const history = [
    turn("THUONG_THAO", "CHO_XU_LY", { actor: "", endedAt: null, recipient: base.author }),
    turn("DUYET_DONG_THOI", "YEU_CAU_SUA", { roleCode: "TRUONG_PHONG_KE_TOAN" }),
    ...["KE_TOAN_TRUONG", "PHAP_CHE", "TRUONG_PHONG"].map(roleCode => turn("DUYET_DONG_THOI", "DONG_Y", { roleCode })),
    reassessed("PHAP_CHE", "PHAP_CHE", { round: 3 }),
  ];
  const back = getContractProgress({ ...negotiated, history, phase4: { ...phase4, required: true } });
  assert.equal(back.negotiation.state, "active");
  assert.equal(back.mustReassess, true);
  assert.equal(back.repeat.state, "pending");
  assert.equal(back.approval.state, "returned");
  assert.equal(back.approval.detail, "Từ chối");
  assert.ok(back.finalRoles.every(role => role.state === "pending"));
  assert.equal(back.sign.state, "pending");
  const next = getContractProgress({ ...negotiated, round: 5, status: "THAM_DINH_LAI", history,
    phase4: { ...phase4, scope: "KE_TOAN" } });
  assert.equal(next.repeat.state, "active");
  assert.equal(next.repeat.detail, "Kế toán");
  assert.equal(next.approval.state, "pending");
});

test("Đối chiếu và chờ xác nhận lại cùng giữ bản ký nháy, bản quét và bốn phiếu đã duyệt", () => {
  const roles = ["PHAP_CHE", "TRUONG_PHONG", "KE_TOAN_TRUONG", "TRUONG_PHONG_KE_TOAN"] as const;
  const turns: ContractPhase4["turns"] = roles.map((role,id) => ({id, role, label:role, name:"Người duyệt", mine:false, state:"approved"}));
  const archive: NonNullable<ContractDetailData["archive"]> = {
    canUpload:true, canAssign:false, canCompare:false, canDecide:true, canCancel:false, candidates:[], assignedTo:null,
    scan:{id:4, name:"Giấy.pdf", size:800, createdAt:timestamp, uploadedBy:"Người quét"},
    report:null, reportId:null, reports:[], readOnly:false, reason:null, decidedBy:null, decidedAt:null, error:null,
  };
  const scan = getContractProgress({ ...negotiated, status:"CHO_BAN_QUET", archive });
  assert.equal(scan.paper.state, "done");
  assert.equal(scan.archive.state, "active");
  assert.equal(scan.current.label, "Chờ đối chiếu bản quét");
  for (const status of ["CHO_LUU_TRU","CHO_XAC_NHAN_LAI"] as const) {
    const progress = getContractProgress({ ...negotiated, status, archive, phase4:{...phase4,turns}, assignees:["Kế toán"] });
    assert.equal(progress.approval.detail, "4/4 đã duyệt");
    assert.equal(progress.sign.state, "done");
    assert.equal(progress.paper.detail, "Người quét");
    assert.equal(progress.digital.state, "done");
    assert.equal(progress.archive.state, "active");
    assert.equal(progress.archive.detail, "Kế toán");
    assert.equal(progress.archive.label, status === "CHO_LUU_TRU" ? "Chờ duyệt lưu" : "Chờ xác nhận lại");
  }
  const decision = { ...negotiated, phase4:{...phase4,turns}, archive:{...archive, decidedBy:"Người lưu", decidedAt:timestamp} };
  const completed = getContractProgress({ ...decision, status:"HOAN_THANH" });
  assert.equal(completed.current.state, "done");
  assert.equal(completed.archive.detail, "Người lưu");
  assert.match(completed.archive.time!, /15:04/);
  const cancelled = getContractProgress({ ...decision, status:"DA_HUY" });
  assert.equal(cancelled.current.state, "cancelled");
  assert.equal(cancelled.archive.state, "cancelled");
  assert.equal(cancelled.archive.label, "Đã hủy");
  assert.equal(cancelled.paper.state, "done");
});
