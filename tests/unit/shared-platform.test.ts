import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import { dateInput, formatCalendarDate, isValidCalendarDate, todayVietnam } from "../../src/lib/shared/date";
import { employeeProfilePath } from "../../src/lib/employee-link";
import { paymentDueDate } from "../../src/lib/payment-request";
import { requestOrigin } from "../../src/lib/shared/request-origin";
import { readWordPart, templateQrDrawing, wordNamespaces } from "../../src/lib/shared/word-qr";

test("Giao ngày tại Việt Nam không làm lệch cột ngày lịch của Prisma", () => {
  const approval = new Date("2026-12-31T17:00:00Z");
  assert.equal(todayVietnam(new Date(+approval - 1)), "2026-12-31");
  assert.equal(todayVietnam(approval), "2027-01-01");
  assert.equal(dateInput(approval), "2026-12-31");
  assert.equal(dateInput(paymentDueDate(approval, "KHAN_CAP")), "2027-01-04");
  assert.equal(formatCalendarDate("2024-02-29"), "29/02/2024");
  assert.equal(formatCalendarDate(null), "");
  assert.equal(formatCalendarDate(undefined, "Chưa xác định"), "Chưa xác định");
  assert.equal(isValidCalendarDate("2024-02-29"), true);
  assert.equal(isValidCalendarDate("2023-02-29"), false);
  assert.equal(isValidCalendarDate("0999-01-01", 1000), false);
  assert.equal(isValidCalendarDate("0000-01-01"), false);
});

test("Đường dẫn QR giữ đúng hồ sơ và chỉ dùng máy chủ của yêu cầu", () => {
  const host = "erp.example:8443";
  const base = "https://" + host;
  const url = base + "/accounting/requests";
  assert.equal(employeeProfilePath(27), "/employees?employeeId=27");
  assert.equal(requestOrigin(new Headers({ host, referer: url })), base);
  assert.equal(requestOrigin(new Headers(), url), base);
  for (const origin of ["https://other.example", "ftp://" + host, "https://user@" + host, "null"]) {
    assert.equal(requestOrigin(new Headers({ host, origin, referer: url }), url), undefined);
  }
});

test("Word dùng chung ảnh QR cùng đích nhưng giữ kích thước của mỗi mẫu", async () => {
  const zip = new JSZip();
  const part = "word/document.xml";
  for (const size of [16, 17]) {
    const shape = await templateQrDrawing(zip, part, "https://erp.example/employees?employeeId=27", "A & B", size, size);
    const extent = shape.getElementsByTagNameNS(wordNamespaces.drawing, "extent")[0];
    assert.equal(extent.getAttribute("cx"), String(size * 36000));
    assert.equal(extent.getAttribute("cy"), String(size * 36000));
  }
  assert.equal(zip.file(/^word\/media\/qr-.*\.png$/).length, 1);
  zip.file(part, "<!DOCTYPE form><form/>");
  await assert.rejects(readWordPart(zip, part), /không hợp lệ/);
});
