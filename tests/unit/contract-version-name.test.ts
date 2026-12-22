import assert from "node:assert/strict";
import test from "node:test";
import { contractVersionName } from "../../src/lib/contract";

const turn = (version: number, outcomeCode: string) => ({ version, outcomeCode });
const seal = (version: number) => turn(version, "CHOT_THUONG_THAO");
const submit = (version: number) => turn(version, "GUI_THAM_DINH_LAI");
const draft = "Bản soạn thảo";
const complete = "Bản hoàn thành thẩm định";
const external = "Bản sau thương thảo";

test("Bổ sung trước khi duyệt thẩm định vẫn là soạn thảo, giữ tên sau khi áp dụng sửa đổi", () => {
  const pending = { version: 3, levelOneVersion: 3, history: [], phase4: { stage: "decide" as const } };
  assert.equal(contractVersionName({ ...pending, version: 0, levelOneVersion: null }), draft);
  assert.equal(contractVersionName(pending), draft + " lần 3");
  const ready = { version: 4, levelOneVersion: 3, history: [seal(3)] };
  assert.deepEqual([1, 2, 3, 4].map(v => contractVersionName(ready, v)),
    [draft, draft + " lần 2", draft + " lần 3", complete]);
});

test("Chỉ có ý kiến trao đổi, bản đầu đủ điều kiện đem đi thương thảo mà không tạo thêm bản", () => {
  const ready = { version: 1, levelOneVersion: 1, history: [], phase4: { stage: "ready" as const } };
  assert.equal(contractVersionName(ready), complete);
  assert.equal(contractVersionName(ready, 1, "TRINH_DUYET"), draft);
  assert.equal(contractVersionName(ready, 1, "THAM_DINH_PHAP_CHE"), draft);
  assert.equal(contractVersionName(ready, 1, "THUONG_THAO"), complete);
  const upload = { ...ready, phase4: { stage: "external" as const } };
  assert.equal(contractVersionName(upload, 0), external);
  assert.equal(contractVersionName(upload), complete);
  const sent = { version: 2, levelOneVersion: 1, history: [submit(1)] };
  assert.equal(contractVersionName(sent, 1), complete);
  assert.equal(contractVersionName(sent), external);
});

test("Xác nhận lại và nhiều lần tải sau thương thảo đánh số riêng cho từng loại bản", () => {
  const data = { version: 5, levelOneVersion: 1, history: [submit(4), seal(3), submit(2), seal(1)] };
  assert.deepEqual([1, 2, 3, 4, 5].map(v => contractVersionName(data, v)),
    [draft, complete, external, complete + " lần 2", external + " lần 2"]);
  assert.equal(contractVersionName({ ...data, history: [...data.history, submit(5)] }), external + " lần 2");
});

test("Yêu cầu sửa sau đồng duyệt trên bản đầu không đổi tên bản đã mang đi thương thảo", () => {
  const data = { version: 1, levelOneVersion: 1, history: [turn(1, "XAC_NHAN_ON_DINH")], phase4: { stage: "seal" as const } };
  assert.equal(contractVersionName(data), complete);
  const fixed = { ...data, version: 2, history: [seal(1), ...data.history] };
  assert.equal(contractVersionName(fixed), complete + " lần 2");
  assert.equal(contractVersionName(fixed, 1), complete);
});
