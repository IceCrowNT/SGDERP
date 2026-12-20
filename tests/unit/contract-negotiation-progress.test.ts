import assert from "node:assert/strict";
import test from "node:test";
import { getContractProgress } from "../../src/components/contracts/contract-progress";
import type { ContractPhase4 } from "../../src/lib/contract";

function progress(stage: ContractPhase4["stage"], required = false) {
  return getContractProgress({
    author: "Người lập", version: 1, round: 1, levelOneVersion: 1, history: [], assignees: [],
    status: "THUONG_THAO",
    phase4: { stage, required, changed: true, scope: null, finalIssue: null, turns: [] },
  });
}

test("Tiến độ phân biệt nháp do nhận đề xuất trên V0 và tệp sau thương thảo", () => {
  const deciding = progress("decide");
  assert.match(deciding.negotiation.label, /xác nhận chỉnh sửa/i);
  assert.equal(deciding.mustReassess, false);
  const seal = progress("seal");
  assert.match(seal.negotiation.label, /xác nhận chỉnh sửa/i);
  assert.equal(seal.mustReassess, false);
  assert.equal(progress("seal", true).mustReassess, true);
  const external = progress("external");
  assert.match(external.negotiation.label, /trình V1 sau thương thảo/);
  assert.equal(external.mustReassess, true);
});
