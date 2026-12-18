import assert from "node:assert/strict";
import test from "node:test";
import { acceptedWordChanges, type StoredAnchor } from "../../src/lib/contract-suggestions";
import { contractWordType } from "../../src/lib/contract-files";
import { contractResolutionSchema, maxSuggestions } from "../../src/lib/validations/contract";

test("Chỉ nhận vị trí trong đúng nhóm, mỗi ý kiến một lần và chỉ khi áp dụng", () => {
  const common = { id: 7, version: 2, revision: 9 };
  const decision = { ...common, decision: "accept" };
  const position = { commentId: 3, offset: 0 };
  const valid = (v: object) => contractResolutionSchema.safeParse(v).success;
  const ids = Array.from({ length: maxSuggestions }, (_, i) => i + 1);
  assert.ok(valid({ ...decision, commentIds: ids, positions: [position] }));
  assert.ok(valid({ ...decision, commentId: 3, positions: [position] }));
  for (const commentIds of [[], [3, 3], [1, 2], [...ids, ids.length + 1]]) {
    assert.ok(!valid({ ...decision, commentIds, positions: [position] }));
  }
  for (const positions of [
    [position, position],
    [{ ...position, offset: -1 }],
    [{ ...position, offset: 1.5 }],
  ]) {
    assert.ok(!valid({ ...decision, commentId: 3, positions }));
  }
  for (const action of ["keep", "undo"]) {
    assert.ok(!valid({ ...common, decision: action, commentIds: [3, 4] }));
    assert.ok(!valid({ ...common, decision: action, commentId: 3, positions: [position] }));
  }
});

function saved(
  quote: string,
  before: number,
  after: number,
  options: { batchSize?: number; offset?: number } = {},
) {
  const anchor: StoredAnchor = {
    page: 1,
    rects: [{ x: 0, y: 0, width: 0.1, height: 0.1 }],
    quote,
    suggestion: { reason: "", resolution: { status: "accepted", round: 2, before, after, ...options } },
  };
  return { anchor, replacement: quote + " mới" };
}

test("Ghép các lần nhận đơn cũ và nhóm theo cặp tệp, giữ cả vị trí 0 đã xác nhận", () => {
  const source = { id: 1, sha256: "gốc", loai_mime: contractWordType };
  const draft = { ...source, id: 3, sha256: "nháp" };
  const first = saved("A", 1, 2);
  const second = saved("B", 2, 3, { batchSize: 2, offset: 0 });
  const third = saved("C", 2, 3, { batchSize: 2, offset: 30 });
  assert.deepEqual(acceptedWordChanges(source, draft, 2, [second, first, third]), [
    { original: "A", replacement: "A mới" },
    { original: "B", replacement: "B mới", offset: 0 },
    { original: "C", replacement: "C mới", offset: 30 },
  ]);
  assert.deepEqual(acceptedWordChanges(source, source, 3, [first, second, third]), []);
  for (const items of [
    [first, second],
    [first, second, third, third],
    [first, second, saved("C", 2, 3)],
    [first, second, saved("C", 1, 3, { batchSize: 2 })],
    [first, saved("B", 3, 2)],
    [saved("A", 3, 2), second, third],
  ]) {
    assert.equal(acceptedWordChanges(source, draft, 2, items), null);
  }
});
