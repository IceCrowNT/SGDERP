import assert from "node:assert/strict";
import test from "node:test";
import { groupContractComments } from "../../src/components/contracts/contract-view";
import type { ContractComment } from "../../src/lib/contract";

const note: ContractComment = {
  id: 1, version: 1, parentId: null, authorEmployeeId: 12, author: "Trần Bảo Nam",
  role: "Trưởng phòng", body: "Nhận xét", createdAt: "2026-12-22T02:27:00Z", anchor: null,
};

test("Tách người trùng tên, giữ phản hồi của người khác dưới đúng ý kiến gốc", () => {
  const other = { ...note, id: 2, authorEmployeeId: 13 };
  const groups = groupContractComments([
    { ...other, id: 3, parentId: 1 },
    note, other,
    { ...note, id: 4, parentId: 1, authorEmployeeId: 14 },
    { ...note, id: 5 },
  ]);
  assert.deepEqual(groups.map(group => [group.author.authorEmployeeId, group.threads.length, group.replyCount]),
    [[12, 2, 2], [13, 1, 0]]);
  assert.deepEqual(groups[0].threads[0].answers.map(reply => reply.id), [3, 4]);
  assert.deepEqual(groups[0].threads[1].answers, []);
  assert.equal(groups[0].multipleRoles, false);
});

test("Gộp người kiêm nhiệm, ưu tiên ý kiến chung và giữ thứ tự trong từng loại", () => {
  const marked = { ...note, anchor: { page: 1, rects: [] } };
  const groups = groupContractComments([
    marked, { ...note, id: 2 }, { ...marked, id: 3, role: "Pháp chế" }, { ...note, id: 4 },
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].multipleRoles, true);
  assert.deepEqual(groups[0].threads.map(({comment}) => comment.id), [2, 4, 1, 3]);
  assert.deepEqual(groupContractComments([]), []);
});
