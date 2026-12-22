import assert from "node:assert/strict";
import test from "node:test";
import { assessmentSteps, getContractProgress } from "../../src/components/contracts/contract-progress";
import type { ContractPhase4 } from "../../src/lib/contract";

function progress(stage: ContractPhase4["stage"], required = false) {
  return getContractProgress({
    author: "Người lập", version: 1, round: 1, levelOneVersion: 1, history: [], assignees: [],
    status: "THUONG_THAO",
    phase4: { stage, required, changed: true, scope: null, finalIssue: null, turns: [] },
  });
}

test("Trưởng phòng Kế toán duyệt thẩm định", () => {
  assert.equal(assessmentSteps.find(step => step.status === "TRUONG_PHONG_KE_TOAN")?.action, "Duyệt thẩm định");
});

test("Tiến độ phân biệt xác nhận thẩm định với chờ trình bản sau thương thảo", () => {
  const deciding = progress("decide");
  assert.equal(deciding.negotiation.label, "Chờ xác nhận thẩm định và thương thảo");
  assert.equal(deciding.mustReassess, false);
  const seal = progress("seal");
  assert.equal(seal.negotiation.label, deciding.negotiation.label);
  assert.equal(seal.mustReassess, false);
  assert.equal(progress("seal", true).mustReassess, true);
  assert.equal(progress("ready").negotiation.label, "Đang thương thảo");
  const external = progress("external");
  assert.equal(external.negotiation.label, "Chờ trình bản sau thương thảo");
  assert.equal(external.mustReassess, true);
});
