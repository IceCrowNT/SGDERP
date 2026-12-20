import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { contractVersionPath, parseContractId } from "../../src/lib/contract-link";
import { qrReturnPath } from "../../src/lib/qr-return-path";
import { middleware } from "../../src/middleware";

test("QR hợp đồng chỉ chuyển tiếp đường dẫn nội bộ với đúng ba ID", () => {
  const path = contractVersionPath(8, 6, 32);
  assert.equal(qrReturnPath(path), "/contracts/8?versionId=6&fileId=32");
  assert.equal(qrReturnPath("/assets?asset=8"), "/assets?asset=8");
  for (const value of [null, undefined, 2, ["2"], "00", "-1", "0", " 2", "1e3", "2147483648"])
    assert.equal(parseContractId(value), null);
  for (const value of [[path], "//app.test" + path, "https://app.test" + path, path + "#a", path + "&next=/profile",
    path + "&fileId=32", path + "%0A", "/contracts/8?versionId=6", "/contracts/8?fileId=32", "/contracts/8",
    contractVersionPath(8, 0, 32), contractVersionPath(8, 6, 2147483648), contractVersionPath(-8, 6, 32)])
    assert.equal(qrReturnPath(value), null);
});

test("Chưa có phiên vẫn trở về đúng bản sau đăng nhập hoặc đổi mật khẩu", async () => {
  const path = contractVersionPath(8, 6, 32);
  for (const from of [path, "/profile?returnTo=" + encodeURIComponent(path)]) {
    const response = await middleware(new NextRequest("https://app.test" + from));
    const login = new URL(response.headers.get("location")!);
    assert.equal(login.pathname, "/login");
    assert.equal(login.searchParams.get("returnTo"), path);
  }
});
