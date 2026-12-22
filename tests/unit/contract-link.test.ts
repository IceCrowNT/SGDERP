import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { contractReportPath, contractVersionPath, parseContractId } from "../../src/lib/contract-link";
import { noticeHref } from "../../src/lib/notification-navigation";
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

test("Chuông phân biệt lượt xử lý và từng báo cáo sai khác của một hợp đồng", () => {
  const notice = { source: "contract" as const, targetId: 8 };
  assert.equal(noticeHref({ ...notice, reportId: null }, "/"), "/contracts/8");
  for (const reportId of [32, 33]) {
    const path = noticeHref({ ...notice, reportId }, "/");
    assert.equal(path, `/contracts/8?reportId=${reportId}`);
    assert.equal(qrReturnPath(path), path);
    for (const invalid of ["//app.test" + path, path + "&reportId=42", path + "&fileId=7", path + "#a",
      path + "&next=/profile", "/contracts/08?reportId=32", "/contracts/8?reportId=0", "/contracts/8?reportId=2147483648"])
      assert.equal(qrReturnPath(invalid), null);
  }
});

test("Chưa có phiên vẫn trở về đúng bản hoặc báo cáo sau đăng nhập hay đổi mật khẩu", async () => {
  for (const path of [contractVersionPath(8, 6, 32), contractReportPath(8, 33)]) {
    for (const from of [path, "/profile?returnTo=" + encodeURIComponent(path)]) {
      const response = await middleware(new NextRequest("https://app.test" + from));
      const login = new URL(response.headers.get("location")!);
      assert.equal(login.pathname, "/login");
      assert.equal(login.searchParams.get("returnTo"), path);
    }
  }
});
