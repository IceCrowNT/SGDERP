import { test } from "node:test";
import assert from "node:assert/strict";
import { ActionError, actionFailure } from "../../src/lib/shared/action-failure";

const options = { prefix: "TB", logName: "notifications", loadMessage: "Lỗi tải", saveMessage: "Lỗi lưu" };

test("lỗi nghiệp vụ chỉ dẫn đăng nhập, tải lại hoặc sửa dữ liệu", () => {
  const rejected = new ActionError("Chưa đăng nhập", "UNAUTHENTICATED");
  assert.equal(actionFailure(rejected, "load", "load", options).recovery, "sign_in");
  const denied = new ActionError("Không đủ quyền", "FORBIDDEN");
  assert.equal(actionFailure(denied, "save", "read", options).recovery, "reload");
  const invalid = new ActionError("Thiếu dữ liệu", "BUSINESS_RULE");
  assert.deepEqual(actionFailure(invalid, "save", "read", options, "VALIDATION"), {
    success: false, code: "VALIDATION", message: invalid.message, recovery: "none", reference: null,
  });
});

test("lỗi hạ tầng chỉ ghi mã tra cứu và mã lỗi, không trả nội dung lỗi cho người dùng", (t) => {
  const log = t.mock.method(console, "error", () => {});
  const error = { code: "P2010", meta: { code: "23505", message: "dữ liệu riêng" } };
  const result = actionFailure(error, "save", "read", options);
  assert.match(result.reference ?? "", /^TB-[A-F0-9]{12}$/);
  assert.equal(result.message, options.saveMessage);
  assert.equal(result.recovery, "retry");
  assert.deepEqual(log.mock.calls[0].arguments, ["notifications", {
    reference: result.reference, action: "read", operation: "save", prismaCode: "P2010", sqlState: "23505",
  }]);
});
