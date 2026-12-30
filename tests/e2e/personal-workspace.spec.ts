import { test, expect, type Page, type Request } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import * as bcrypt from "bcryptjs";
import sharp from "sharp";
import { signAccount } from "../helpers/account-fixture";
import { usernameBase } from "../../src/lib/username";
import { removeAvatar } from "../../src/lib/profile-storage";
test.describe.configure({ mode: "serial" });
const db = new PrismaClient();
const run = randomUUID().replaceAll("-", "").slice(0, 8);
let company: number, department: number;
type Identity = {
  id: number;
  company_id: number;
  phien_ban_dang_nhap: number;
};
let admin: Identity, plain: Identity, sibling: Identity, hr: Identity;
let personId: number;
const password = `Test-${randomUUID()}`;
let issued: { username: string; password: string };
const isAction = (r: Request) =>
  r.method() === "POST" && Boolean(r.headers()["next-action"]);
async function replay(page: Page, req: Request, args: unknown[]) {
  return (
    await page.request.post(new URL(req.url()).pathname, {
      headers: {
        "Next-Action": req.headers()["next-action"],
        "Content-Type": req.headers()["content-type"],
      },
      data: JSON.stringify(args),
    })
  ).text();
}
async function role(code: string, grants: [string, string][]) {
  const permissions = await db.quyen.findMany({
    where: {
      OR: grants.map(([phan_he, hanh_dong]) => ({ phan_he, hanh_dong })),
    },
  });
  return db.vai_tro.create({
    data: {
      company_id: company,
      ma_vai_tro: code,
      ten_vai_tro: code,
      danh_sach_quyen: {
        create: permissions.map((p) => ({ permission_id: p.id })),
      },
    },
  });
}
test.beforeAll(async () => {
  company = (
    await db.cong_ty.create({ data: { ten_cong_ty: `Personal ${run}` } })
  ).id;
  department = (
    await db.phong_ban.create({
      data: {
        company_id: company,
        ma_phong_ban: "TEST",
        ten_phong_ban: "Phòng cá nhân thử nghiệm",
      },
    })
  ).id;
  personId = (
    await db.nhan_su.create({
      data: {
        company_id: company,
        department_id: department,
        ho_ten: "Nhân viên cá nhân thử nghiệm",
        tinh_trang_lam_viec: "ACTIVE",
      },
    })
  ).id;
  const a = await role("ADMIN", [
    ["HR", "MANAGE"],
    ["ACCOUNTS", "MANAGE"],
    ["ROLES", "MANAGE"],
  ]);
  const h = await role("HR", [["HR", "MANAGE"]]);
  const hash = await bcrypt.hash(password, 10);
  admin = await db.tai_khoan.create({
    data: {
      company_id: company,
      ten_dang_nhap: `personal-admin-${run}`,
      ten_hien_thi: "Quản trị thử nghiệm",
      mat_khau_bam: hash,
      danh_sach_vai_tro: { create: { role_id: a.id } },
    },
  });
  hr = await db.tai_khoan.create({
    data: {
      company_id: company,
      ten_dang_nhap: `personal-hr-${run}`,
      ten_hien_thi: "HR thử nghiệm",
      mat_khau_bam: hash,
      danh_sach_vai_tro: { create: { role_id: h.id } },
    },
  });
  plain = await db.tai_khoan.create({
    data: {
      company_id: company,
      employee_id: personId,
      ten_dang_nhap: `personal-user-${run}`,
      ten_hien_thi: "Nhân viên",
      mat_khau_bam: hash,
    },
  });
  sibling = await db.tai_khoan.create({
    data: {
      company_id: company,
      employee_id: personId,
      ten_dang_nhap: `personal-sibling-${run}`,
      ten_hien_thi: "Tài khoản thứ hai",
      mat_khau_bam: hash,
    },
  });
});
test.afterAll(async () => {
  if (company) {
    const people = await db.nhan_su.findMany({
      where: { company_id: company },
      select: { duong_dan_anh_dai_dien: true },
    });
    for (const p of people) await removeAvatar(p.duong_dan_anh_dai_dien);
    await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        "SET LOCAL session_replication_role = replica",
      );
      await tx.muc_ke_hoach.deleteMany({ where: { company_id: company } });
      await tx.ke_hoach_nam.deleteMany({ where: { company_id: company } });
      await tx.lich_su_cong_viec.deleteMany({ where: { company_id: company } });
      await tx.cong_viec_ho_tro.deleteMany({ where: { company_id: company } });
      await tx.lich_su_quy_trinh.deleteMany({
        where: { company_id: company },
      });
      await tx.buoc_xu_ly_quy_trinh.deleteMany({
        where: { company_id: company },
      });
      await tx.ho_so_quy_trinh.deleteMany({
        where: { company_id: company },
      });
      await tx.buoc_mau_quy_trinh.deleteMany({
        where: { company_id: company },
      });
      await tx.mau_quy_trinh.deleteMany({
        where: { company_id: company },
      });
      await tx.nhat_ky_hoat_dong.deleteMany({
        where: { company_id: company },
      });
      const roles = await tx.vai_tro.findMany({
        where: { company_id: company },
      });
      await tx.tai_khoan_vai_tro.deleteMany({
        where: { role_id: { in: roles.map((r) => r.id) } },
      });
      await tx.vai_tro_quyen.deleteMany({
        where: { role_id: { in: roles.map((r) => r.id) } },
      });
      await tx.tai_khoan.deleteMany({ where: { company_id: company } });
      await tx.nhan_su.deleteMany({ where: { company_id: company } });
      await tx.phong_ban.deleteMany({ where: { company_id: company } });
      await tx.vai_tro.deleteMany({ where: { company_id: company } });
      await tx.cong_ty.delete({ where: { id: company } });
    });
  }
  await db.$disconnect();
});
test("create employee with DEFAULT, collision-safe username and atomic account; HR-only cannot grant", async ({
  page,
  context,
  browser,
}) => {
  await signAccount(context, admin);
  await page.goto("/employees");
  await page.getByRole("button", { name: "Thêm nhân sự", exact: true }).click();
  await page
    .getByLabel("Họ và tên", { exact: true })
    .fill(`Dương Hoàng Nam${run}`);
  await page.getByRole("combobox", { name: "Phòng ban", exact: true }).click();
  await page
    .getByRole("option", { name: "Phòng cá nhân thử nghiệm", exact: true })
    .click();
  await expect(
    page.getByRole("checkbox", { name: "Tạo tài khoản đăng nhập" }),
  ).toBeChecked();
  await page.getByText("Tùy chọn nâng cao", { exact: true }).click();
  const initialPassword = page.getByLabel("Mật khẩu khởi tạo", { exact: true });
  await initialPassword.fill(password);
  await expect(initialPassword).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Hiện mật khẩu", exact: true }).click();
  await expect(initialPassword).toHaveAttribute("type", "text");
  await expect(initialPassword).toHaveValue(password);
  await page.getByRole("button", { name: "Ẩn mật khẩu", exact: true }).press("Enter");
  await expect(initialPassword).toHaveAttribute("type", "password");
  await expect(page.getByTestId("issued-password")).toHaveCount(0);
  await initialPassword.fill("");
  const sent = page.waitForRequest(isAction);
  await page.getByRole("button", { name: "Lưu hồ sơ", exact: true }).click();
  const req = await sent;
  await expect(page.getByTestId("issued-username")).toBeVisible();
  issued = {
    username: (await page.getByTestId("issued-username").textContent())!,
    password: (await page.getByTestId("issued-password").textContent())!,
  };
  const base = usernameBase(`Dương Hoàng Nam${run}`);
  expect(issued.username).toBe(base);
  const account = await db.tai_khoan.findUniqueOrThrow({
    where: { ten_dang_nhap: base },
    include: { danh_sach_vai_tro: { include: { vai_tro: true } } },
  });
  expect(account.bat_buoc_doi_mat_khau).toBe(true);
  expect(account.danh_sach_vai_tro.map((r) => r.vai_tro.ma_vai_tro)).toEqual([
    "DEFAULT",
  ]);
  const hrPermission = await db.quyen.findFirstOrThrow({
    where: { phan_he: "HR", hanh_dong: "VIEW" },
  });
  const rolePage = await context.newPage();
  await rolePage.goto("/roles");
  await rolePage.getByRole("link", { name: "Sửa vai trò Nhân viên cơ bản", exact: true }).click();
  await rolePage.getByRole("radiogroup", { name: "Nhân sự và phòng ban" }).getByRole("radio", { name: "Xem", exact: true }).check();
  await rolePage.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(rolePage).toHaveURL(/\/roles$/);
  const roleGrant = { role_id: account.danh_sach_vai_tro[0].role_id, permission_id: hrPermission.id };
  expect(await db.vai_tro_quyen.count({ where: roleGrant })).toBe(1);
  await rolePage.close();
  const args = {
    fullName: `Đinh Hoài Nam${run}`,
    departmentId: department,
    employmentStatus: "ACTIVE",
    createAccount: true,
    accountPassword: password,
  };
  const second = await browser.newContext();
  await signAccount(second, admin);
  const secondPage = await second.newPage();
  try {
    const results = await Promise.all([
      replay(page, req, [args]),
      replay(secondPage, req, [args]),
    ]);
    expect(results.every((r) => r.includes('"success":true'))).toBe(true);
  } finally {
    await second.close();
  }
  expect(
    await db.tai_khoan.count({
      where: { ten_dang_nhap: { in: [base, `${base}1`, `${base}2`] } },
    }),
  ).toBe(3);
  await db.vai_tro_quyen.delete({ where: { role_id_permission_id: roleGrant } });
  const manual = await browser.newContext();
  try {
    const manualPage = await manual.newPage();
    await manualPage.goto("/login");
    await manualPage.getByLabel("Tên đăng nhập", { exact: true }).fill(`${base}1`);
    await manualPage.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await manualPage.getByRole("button", { name: /Đăng nhập/ }).click();
    await expect(manualPage).toHaveURL(/\/profile$/);
    await expect(manualPage.getByText("Bạn đang dùng mật khẩu tạm.", { exact: false })).toBeVisible();
    await manualPage.goto("/");
    await expect(manualPage).toHaveURL(/\/profile$/);
  } finally {
    await manual.close();
  }
  await signAccount(context, hr);
  expect(await replay(page, req, [args])).toContain(
    "Không có quyền quản lý tài khoản",
  );
  expect(
    await replay(page, req, [
      { ...args, createAccount: false, accountPassword: "", fullName: "Chỉ tạo người" },
    ]),
  ).toContain('"success":true');
  expect(
    await db.tai_khoan.count({
      where: {
        nhan_su: { ho_ten: "Chỉ tạo người", company_id: company },
      },
    }),
  ).toBe(0);
  const logs = JSON.stringify(
    await db.nhat_ky_hoat_dong.findMany({
      where: { company_id: company },
    }),
  );
  expect(logs).not.toContain(issued.password);
  expect(logs).not.toContain(password);
  expect(logs).not.toContain(account.mat_khau_bam);
});
test("new account may confirm the same temporary password; failures keep the restriction and success revokes old sessions only", async ({
  page,
  context,
  browser,
}) => {
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill(issued.username);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(issued.password);
  await page.getByRole("button", { name: /Đăng nhập/ }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole("tab", { name: "Thông tin cá nhân" })).toBeDisabled();
  await expect(page.getByText("Bạn đang dùng mật khẩu tạm.", { exact: false })).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/\/profile$/);
  const owner = await db.tai_khoan.findUniqueOrThrow({
    where: { ten_dang_nhap: issued.username },
  });
  const samePersonAccount = await db.tai_khoan.create({
    data: {
      company_id: company,
      employee_id: owner.employee_id,
      ten_dang_nhap: `same-person-${run}`,
      ten_hien_thi: "Tài khoản phụ",
      mat_khau_bam: await bcrypt.hash(password, 10),
    },
  });
  const old = await browser.newContext();
  await old.addCookies(await context.cookies());
  for (const invalid of [
    { current: "Wrong-current-password", next: "New-test-Password-456", confirmation: "New-test-Password-456", error: "Mật khẩu hiện tại không đúng." },
    { current: issued.password, next: "New-test-Password-456", confirmation: "Other-password-789", error: "Mật khẩu nhập lại chưa khớp" },
  ]) {
    await page.getByLabel("Mật khẩu hiện tại", { exact: true }).fill(invalid.current);
    await page.getByLabel("Mật khẩu mới", { exact: true }).fill(invalid.next);
    await page.getByLabel("Nhập lại mật khẩu mới", { exact: true }).fill(invalid.confirmation);
    await page.getByRole("button", { name: "Đổi mật khẩu", exact: true }).click();
    await expect(page.getByText(invalid.error, { exact: true }).first()).toBeVisible();
    const unchanged = await db.tai_khoan.findUniqueOrThrow({ where: { id: owner.id } });
    expect(unchanged.bat_buoc_doi_mat_khau).toBe(true);
    expect(unchanged.phien_ban_dang_nhap).toBe(owner.phien_ban_dang_nhap);
    expect(unchanged.mat_khau_bam).toBe(owner.mat_khau_bam);
  }
  await page
    .getByLabel("Mật khẩu hiện tại", { exact: false })
    .fill(issued.password);
  await page
    .getByLabel("Mật khẩu mới", { exact: true })
    .fill(issued.password);
  await page
    .getByLabel("Nhập lại mật khẩu mới", { exact: false })
    .fill(issued.password);
  await page.getByRole("button", { name: "Đổi mật khẩu", exact: true }).click();
  await expect(
    page.getByText("Đã đổi mật khẩu và thu hồi các phiên cũ."),
  ).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Bàn làm việc", exact: true })).toBeVisible();
  const oldPage = await old.newPage();
  await oldPage.goto("/profile");
  await expect(oldPage).toHaveURL(/\/login$/);
  await old.close();
  expect((await db.tai_khoan.findUniqueOrThrow({ where: { id: owner.id } })).bat_buoc_doi_mat_khau).toBe(false);
  await context.clearCookies();
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill(issued.username);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(issued.password);
  await page.getByRole("button", { name: /Đăng nhập/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Bàn làm việc", exact: true })).toBeVisible();
  expect(
    (
      await db.tai_khoan.findUniqueOrThrow({
        where: { id: samePersonAccount.id },
      })
    ).phien_ban_dang_nhap,
  ).toBe(0);
  const untouched = await db.tai_khoan.findUniqueOrThrow({
    where: { id: samePersonAccount.id },
  });
  expect(untouched.mat_khau_bam).toBe(samePersonAccount.mat_khau_bam);
  await page.goto("/employees");
  await expect(page.getByText("Không có quyền xem nhân sự.")).toBeVisible();
});
test("accounts form reveals passwords without submitting; every issued or reset password requires a change", async ({
  page,
  context,
  browser,
}) => {
  await signAccount(context, admin);
  await page.goto("/accounts");
  let submitted = 0;
  page.on("request", (request) => { if (isAction(request)) submitted++; });
  for (const manual of [true, false]) {
    await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
    const dialog = page.getByRole("dialog");
    const input = dialog.getByLabel("Mật khẩu", { exact: true });
    await expect(input).toHaveAttribute("type", "password");
    await input.fill(password);
    const before = submitted;
    await dialog.getByRole("button", { name: "Hiện mật khẩu", exact: true }).click();
    await expect(input).toHaveAttribute("type", "text");
    await expect(input).toHaveValue(password);
    const hide = dialog.getByRole("button", { name: "Ẩn mật khẩu", exact: true });
    await hide.focus();
    await page.keyboard.press("Space");
    await expect(input).toHaveAttribute("type", "password");
    expect(submitted).toBe(before);
    await dialog.getByRole("combobox", { name: "Nhân sự sở hữu", exact: true }).click();
    await page.getByRole("option", { name: /Nhân viên cá nhân thử nghiệm/ }).click();
    if (!manual) await input.fill("");
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (manual) await page.screenshot({ path: "outputs/password-policy-20261120/account-password-mobile.png" });
    await dialog.getByRole("button", { name: "Lưu tài khoản", exact: true }).click();
    await expect(dialog.getByTestId("issued-username")).toBeVisible();
    const loginName = (await dialog.getByTestId("issued-username").textContent())!;
    const loginPassword = (await dialog.getByTestId("issued-password").textContent())!;
    if (manual) expect(loginPassword).toBe(password);
    await expect(dialog.getByText(/Người dùng cần đổi mật khẩu ở lần đăng nhập tiếp theo/)).toBeVisible();
    const account = await db.tai_khoan.findUniqueOrThrow({ where: { ten_dang_nhap: loginName } });
    expect(account.bat_buoc_doi_mat_khau).toBe(true);
    expect(await bcrypt.compare(loginPassword, account.mat_khau_bam)).toBe(true);
    const user = await browser.newContext();
    try {
      const userPage = await user.newPage();
      await userPage.goto("/login");
      await userPage.getByLabel("Tên đăng nhập", { exact: true }).fill(loginName);
      await userPage.getByLabel("Mật khẩu", { exact: true }).fill(loginPassword);
      await userPage.getByRole("button", { name: /Đăng nhập/ }).click();
      await expect(userPage).toHaveURL(/\/profile$/);
      await expect(userPage.getByText("Bạn đang dùng mật khẩu tạm.", { exact: false })).toBeVisible();
      await userPage.goto("/");
      await expect(userPage).toHaveURL(/\/profile$/);
      await userPage.getByLabel("Mật khẩu hiện tại", { exact: true }).fill(loginPassword);
      await userPage.getByLabel("Mật khẩu mới", { exact: true }).fill(`${password}-personal`);
      await userPage.getByLabel("Nhập lại mật khẩu mới", { exact: true }).fill(`${password}-personal`);
      await userPage.getByRole("button", { name: "Đổi mật khẩu", exact: true }).click();
      await expect(userPage.getByText("Đã đổi mật khẩu và thu hồi các phiên cũ.", { exact: true })).toBeVisible();
      expect((await db.tai_khoan.findUniqueOrThrow({ where: { id: account.id } })).bat_buoc_doi_mat_khau).toBe(false);
      await userPage.goto("/");
      await expect(userPage.getByRole("heading", { name: "Bàn làm việc", exact: true })).toBeVisible();
      await dialog.getByRole("button", { name: "Đã lưu thông tin bàn giao" }).click();
      if (manual) {
        await page.getByRole("row").filter({ has: page.getByText(loginName, { exact: true }) })
          .getByRole("button", { name: "Sửa tài khoản", exact: true }).click();
        await expect(input).toHaveAttribute("type", "password");
        await expect(input).toHaveValue("");
        const resetPassword = `${password}-reset`;
        await input.fill(resetPassword);
        await dialog.getByRole("button", { name: "Lưu tài khoản", exact: true }).click();
        await expect(dialog.getByText(/cần đổi mật khẩu ở lần đăng nhập tiếp theo/)).toBeVisible();
        expect((await db.tai_khoan.findUniqueOrThrow({ where: { id: account.id } })).bat_buoc_doi_mat_khau).toBe(true);
        await userPage.goto("/");
        await expect(userPage).toHaveURL(/\/login$/);
        await userPage.getByLabel("Tên đăng nhập", { exact: true }).fill(loginName);
        await userPage.getByLabel("Mật khẩu", { exact: true }).fill(resetPassword);
        await userPage.getByRole("button", { name: /Đăng nhập/ }).click();
        await expect(userPage).toHaveURL(/\/profile$/);
        await expect(userPage.getByText("Bạn đang dùng mật khẩu tạm.", { exact: false })).toBeVisible();
        await userPage.goto("/");
        await expect(userPage).toHaveURL(/\/profile$/);
        await userPage.getByLabel("Mật khẩu hiện tại", { exact: true }).fill(resetPassword);
        await userPage.getByLabel("Mật khẩu mới", { exact: true }).fill(`${password}-after-reset`);
        await userPage.getByLabel("Nhập lại mật khẩu mới", { exact: true }).fill(`${password}-after-reset`);
        await userPage.getByRole("button", { name: "Đổi mật khẩu", exact: true }).click();
        await expect(userPage.getByText("Đã đổi mật khẩu và thu hồi các phiên cũ.", { exact: true })).toBeVisible();
        await userPage.goto("/");
        await expect(userPage.getByRole("heading", { name: "Bàn làm việc", exact: true })).toBeVisible();
        await dialog.getByRole("button", { name: "Đã lưu thông tin bàn giao" }).click();
      }
    } finally {
      await user.close();
    }
  }
});
test("personal profile excludes HR notes; rejects ID injection; avatar upload, protected read and removal", async ({
  page,
  context,
  browser,
}) => {
  await db.nhan_su.update({
    where: { id: personId },
    data: { ghi_chu_nhan_su_hr: "PRIVATE-HR-NOTE" },
  });
  await signAccount(context, plain);
  await page.goto("/profile");
  expect(await page.content()).not.toContain("PRIVATE-HR-NOTE");
  await page.getByLabel("Điện thoại", { exact: true }).fill("0901234567");
  const sent = page.waitForRequest(isAction);
  await page.getByRole("button", { name: "Lưu thông tin cá nhân" }).click();
  const req = await sent;
  await expect(page.getByText("Đã lưu thông tin cá nhân.")).toBeVisible();
  expect(
    await replay(page, req, [
      { phone: "0900000000", email: "", address: "", employeeId: 999 },
    ]),
  ).toContain('"success":false');
  expect(
    (await db.nhan_su.findUniqueOrThrow({ where: { id: personId } }))
      .so_dien_thoai,
  ).toBe("0901234567");
  const png = await sharp({
    create: { width: 2400, height: 2000, channels: 3, background: "#da241b" },
  })
    .png({ compressionLevel: 0 })
    .toBuffer();
  expect(png.length).toBeGreaterThan(12 * 1024 * 1024);
  await page
    .getByLabel("Ảnh đại diện")
    .setInputFiles({ name: "avatar.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Thay ảnh" }).click();
  await expect(page.getByText("Đã cập nhật ảnh đại diện.")).toBeVisible();
  const url = (
    await db.nhan_su.findUniqueOrThrow({ where: { id: personId } })
  ).duong_dan_anh_dai_dien!;
  const saved = await page.request.get(url);
  expect(saved.status()).toBe(200);
  expect(await sharp(await saved.body()).metadata()).toMatchObject({ format: "webp", width: 512, height: 512 });
  const other = await browser.newContext();
  await signAccount(
    other,
    await db.tai_khoan.findUniqueOrThrow({
      where: { ten_dang_nhap: issued.username },
    }),
  );
  expect((await other.request.get(url)).status()).toBe(404);
  await other.close();
  await page.getByLabel("Ảnh đại diện").setInputFiles({
    name: "bad.png",
    mimeType: "image/png",
    buffer: Buffer.from("<svg/>"),
  });
  await page.getByRole("button", { name: "Thay ảnh" }).click();
  await expect(
    page.getByText("Chỉ nhận ảnh JPEG, PNG hoặc WebP hợp lệ."),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "outputs/personal-workspace/profile-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Xóa ảnh", exact: true }).click();
  await expect(page.getByText("Đã xóa ảnh đại diện.")).toBeVisible();
  expect((await page.request.get(url)).status()).toBe(404);
});
test("workflow rights are assigned centrally without user activation; revocation is immediate", async ({
  page,
  context,
}) => {
  await signAccount(context, admin);
  const linksBefore = await db.tai_khoan_vai_tro.count({
    where: { account_id: admin.id },
  });
  await page.goto("/workflows");
  await expect(page.getByText("Bạn chưa được cấp quyền sử dụng quy trình.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: /Thiết lập|Xác nhận/ })).toHaveCount(0);
  expect(await db.tai_khoan_vai_tro.count({
    where: { account_id: admin.id },
  })).toBe(linksBefore);
  await page.getByRole("link", { name: "Vai trò và phân quyền", exact: true }).click();
  await page.getByRole("link", { name: "Thêm vai trò", exact: true }).click();
  await page.getByRole("navigation", { name: "Phân hệ quyền" }).getByRole("button", { name: "Quy trình", exact: true }).click();
  await page.getByLabel("Mã vai trò", { exact: true }).fill("COORDINATOR");
  await page.getByLabel("Tên vai trò", { exact: true }).fill("Điều phối thử nghiệm");
  await page.getByRole("checkbox", { name: "Quản lý mẫu và điều phối", exact: true }).check();
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page).toHaveURL(/\/roles$/);
  await page.getByRole("tab", { name: "Gán vai trò" }).click();
  await page.getByRole("button", { name: `Vai trò của personal-admin-${run}`, exact: true }).click();
  await page.getByRole("checkbox", { name: /Điều phối thử nghiệm/ }).check();
  await page.getByRole("button", { name: "Lưu phân quyền", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Vai trò của tài khoản" }).getByText("Quyền hiện tại", { exact: true })).toBeVisible();
  await page.goto("/workflows");
  await expect(page.getByRole("button", { name: "Tạo mẫu đầu tiên" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Thiết lập|Xác nhận/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Tạo mẫu đầu tiên" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goto("/roles");
  await page.getByRole("tab", { name: "Gán vai trò" }).click();
  await page.getByRole("button", { name: `Vai trò của personal-admin-${run}`, exact: true }).click();
  await page.getByRole("checkbox", { name: /Điều phối thử nghiệm/ }).uncheck();
  await page.getByRole("button", { name: "Lưu phân quyền", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Vai trò của tài khoản" }).getByText("Quyền hiện tại", { exact: true })).toBeVisible();
  await page.goto("/workflows");
  await expect(page.getByRole("button", { name: "Tạo mẫu đầu tiên" })).toHaveCount(0);
  await signAccount(context, plain);
  await page.goto("/workflows");
  await expect(page.getByText(/Liên hệ người quản lý phân quyền/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Vai trò và phân quyền", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Thiết lập|Xác nhận/ })).toHaveCount(0);
});
test("dashboard counts all own records beyond 200; sibling without workflow sees no workflow data", async ({
  page,
  context,
}) => {
  const r = await role("REQUESTER", [
    ["WORKFLOW", "VIEW"],
    ["WORKFLOW", "CREATE"],
  ]);
  await db.tai_khoan_vai_tro.create({
    data: {
      account_id: plain.id,
      role_id: r.id,
    },
  });
  const template = await db.mau_quy_trinh.create({
    data: {
      company_id: company,
      tai_khoan_tao_id: admin.id,
      ma: "PERSONAL",
      ten: "Personal test",
    },
  });
  await db.ho_so_quy_trinh.createMany({
    data: Array.from({ length: 205 }, (_, i) => ({
      company_id: company,
      mau_quy_trinh_id: template.id,
      tieu_de: `Yêu cầu cá nhân ${i}`,
      noi_dung: "test",
      nguoi_gui_id: personId,
      phong_nguoi_gui_id: department,
      tai_khoan_tao_id: plain.id,
    })),
  });
  await signAccount(context, plain);
  await page.goto("/?view=draft");
  await page.getByRole("button", { name: "Bộ lọc" }).click();
  await expect(page.getByRole("menuitem", { name: /Bản nháp của tôi.*205/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByText("Trang 1/21 · 205 mục"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sau", exact: true }).click();
  await expect(
    page.getByText("Trang 2/21 · 205 mục"),
  ).toBeVisible();
  await expect(
    page.getByText("Yêu cầu cá nhân 204", { exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: "outputs/personal-workspace/dashboard-desktop.png",
    fullPage: true,
  });
  await signAccount(context, sibling);
  await page.reload();
  await page.getByRole("button", { name: "Bộ lọc" }).click();
  await expect(page.getByRole("menuitem", { name: /Chờ tôi duyệt.*0/ })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /Bản nháp của tôi.*205/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("personal inbox separates my turn, outgoing work and department coordination", async ({ page, context }) => {
  test.setTimeout(180_000);
  const grants = await role("INBOX", [
    ["SUPPORT_TASK", "VIEW"], ["SUPPORT_TASK", "EXECUTE"], ["SUPPORT_TASK", "ACCEPT"], ["SUPPORT_TASK", "MANAGE"],
    ["WORKFLOW", "VIEW"], ["WORKFLOW", "APPROVE"], ["WORKFLOW", "MANAGE"], ["ANNUAL_PLAN", "VIEW"], ["ANNUAL_PLAN", "UPDATE"],
  ]);
  await db.tai_khoan_vai_tro.create({ data: { account_id: plain.id, role_id: grants.id } });
  const other = await db.nhan_su.create({ data: {
    company_id: company, department_id: department, ho_ten: "Người duyệt thử", tinh_trang_lam_viec: "ACTIVE",
  } });
  await db.phong_ban.update({ where: { id: department }, data: { nguoi_phu_trach_id: personId } });
  const tpl = await db.mau_quy_trinh.create({ data: { company_id: company, tai_khoan_tao_id: plain.id, ma: "HOPVIEC", ten: "Đi lại" } });
  const step = await db.buoc_mau_quy_trinh.create({ data: {
    company_id: company, mau_quy_trinh_id: tpl.id, thu_tu: 1, ten: "Duyệt chi phí taxi",
    loai_buoc: "APPROVAL", cach_chon_nguoi: "SPECIFIC_EMPLOYEE", nguoi_chi_dinh_id: other.id,
  } });
  for (const [title, sender, assignee] of [
    ["Taxi tôi gửi", personId, other.id], ["Taxi cần tôi duyệt", other.id, personId],
  ] as const) {
    const record = await db.ho_so_quy_trinh.create({ data: { company_id: company, mau_quy_trinh_id: tpl.id,
      tai_khoan_tao_id: plain.id, nguoi_gui_id: sender, phong_nguoi_gui_id: department, tieu_de: title,
      noi_dung: title, trang_thai: "IN_PROGRESS", thoi_diem_gui: new Date() } });
    await db.buoc_xu_ly_quy_trinh.create({ data: { company_id: company, ho_so_quy_trinh_id: record.id,
      mau_quy_trinh_id: tpl.id, buoc_mau_quy_trinh_id: step.id, trang_thai: "PENDING", nguoi_duoc_giao_id: assignee,
      thoi_diem_bat_dau: new Date() } });
  }
  // Bước duyệt đã xong, hồ sơ còn mở. Một hồ sơ cũ bị hủy vẫn phải vào lịch sử.
  const oldDate = new Date(Date.now() - 45 * 86400000);
  const flow = { company_id: company, mau_quy_trinh_id: tpl.id, tai_khoan_tao_id: plain.id,
    nguoi_gui_id: other.id, phong_nguoi_gui_id: department, noi_dung: "Hồ sơ taxi", thoi_diem_gui: oldDate };
  const reviewed = await db.ho_so_quy_trinh.create({ data: { ...flow, tieu_de: "Taxi đã duyệt", trang_thai: "IN_PROGRESS" } });
  await db.buoc_xu_ly_quy_trinh.create({ data: { company_id: company, ho_so_quy_trinh_id: reviewed.id,
    mau_quy_trinh_id: tpl.id, buoc_mau_quy_trinh_id: step.id, trang_thai: "APPROVED", nguoi_duoc_giao_id: personId,
    thoi_diem_bat_dau: oldDate, thoi_diem_ket_thuc: new Date() } });
  await db.ho_so_quy_trinh.create({ data: { ...flow, nguoi_gui_id: personId, tieu_de: "Taxi đã hủy",
    trang_thai: "CANCELLED", thoi_diem_ket_thuc: oldDate } });
  const since = new Date(Date.now() - 86400000);
  const base = { company_id: company, noi_dung: "Thử hộp việc", hang_muc: "IT", tai_khoan_tao_id: plain.id,
    nguoi_yeu_cau_id: personId, phong_ho_tro_id: department, nghiem_thu_bat_buoc: false, bat_dau_luc: since,
    request_hash: "a".repeat(64) };
  function event(version: number, hanh_dong: "TAO" | "NHAN" | "BAO_XONG" | "TU_CHOI_YEU_CAU", person = personId) {
    return { company_id: company, version, operation_id: randomUUID(), request_hash: base.request_hash,
      tai_khoan_thao_tac_id: plain.id, nhan_su_thao_tac_id: person, hanh_dong, ket_qua: {},
      lan_bao_xong: hanh_dong === "BAO_XONG" ? 1 : null, ly_do: hanh_dong === "TU_CHOI_YEU_CAU" ? "Đã xử lý qua kênh khác" : null };
  }
  async function createTicket(data: import("@prisma/client").Prisma.cong_viec_ho_troUncheckedCreateInput) {
    return db.$transaction(async tx => {
      const t = await tx.cong_viec_ho_tro.create({ data });
      await tx.lich_su_cong_viec.create({ data: { ...event(1, "TAO", data.nguoi_yeu_cau_id), cong_viec_id: t.id } });
      return t;
    });
  }
  const ticket = await createTicket({ ...base, request_id: randomUUID(), tieu_de: "Nghiệm thu máy in",
    loai_dich_nhan: "CA_NHAN", nguoi_duoc_yeu_cau_id: other.id, nguoi_nghiem_thu_id: personId,
    che_do_nghiem_thu: "NGUOI_YEU_CAU", han_hoan_thanh: new Date(Date.now() - 3600000) });
  await db.$transaction([
    db.cong_viec_ho_tro.update({ where: { id: ticket.id }, data: { version: 2, trang_thai: "DANG_THUC_HIEN", nguoi_thuc_hien_id: other.id, nhan_luc: since } }),
    db.lich_su_cong_viec.create({ data: { ...event(2, "NHAN", other.id), cong_viec_id: ticket.id } }),
  ]);
  await db.$transaction([
    db.cong_viec_ho_tro.update({ where: { id: ticket.id }, data: { version: 3, trang_thai: "CHO_NGHIEM_THU", so_lan_bao_xong: 1, bao_xong_luc: new Date() } }),
    db.lich_su_cong_viec.create({ data: { ...event(3, "BAO_XONG", other.id), cong_viec_id: ticket.id } }),
  ]);
  await createTicket({ ...base, request_id: randomUUID(), tieu_de: "Phòng chờ phân công",
    nguoi_yeu_cau_id: other.id, loai_dich_nhan: "PHONG_BAN", che_do_nghiem_thu: "KHONG_CAN" });
  const rejected = await createTicket({ ...base, request_id: randomUUID(), tieu_de: "Yêu cầu bị từ chối",
    loai_dich_nhan: "CA_NHAN", nguoi_duoc_yeu_cau_id: other.id, che_do_nghiem_thu: "KHONG_CAN" });
  await db.$transaction([
    db.cong_viec_ho_tro.update({ where: { id: rejected.id }, data: { version: 2, trang_thai: "TU_CHOI" } }),
    db.lich_su_cong_viec.create({ data: { ...event(2, "TU_CHOI_YEU_CAU", other.id), cong_viec_id: rejected.id } }),
  ]);

  const plan = await db.ke_hoach_nam.create({data: {
    company_id: company, department_id: department, nam: 2026, tieu_de: "Kế hoạch hộp việc",
  }});
  const item = await db.muc_ke_hoach.create({data: {
    company_id: company, ke_hoach_id: plan.id, loai: "CONG_VIEC", tieu_de: "Kiểm tra máy in định kỳ",
    nguoi_thuc_hien_id: personId,
  }});
  await db.ke_hoach_nam.update({where: {id: plan.id}, data: {
    trang_thai: "CHO_DUYET", nguoi_trinh_id: plain.id, trinh_luc: new Date(),
  }});
  await db.ke_hoach_nam.update({where: {id: plan.id}, data: {
    trang_thai: "CO_HIEU_LUC", nguoi_duyet_id: admin.id, duyet_luc: new Date(),
  }});
  await signAccount(context, plain);
  await page.goto("/");
  await expect(page.getByRole("tablist", { name: "Bàn làm việc" }).getByRole("tab")).toHaveText([
    "Tổng hợp", "Trợ lý AI", "Lịch cá nhân",
  ]);
  await expect(page.getByRole("tab", { name: "Tổng hợp" })).toHaveAttribute("aria-selected", "true");
  const inbox = page.getByRole("region", { name: "Hộp việc cá nhân" });
  const rows = inbox.getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(page.getByRole("button", { name: /^(Bản nháp|Giao việc)/ })).toHaveCount(0);
  await expect(rows.first()).toContainText("Tôi cần nghiệm thu");
  await expect(rows.first()).toContainText("3/4 bước · 75%");
  await expect(rows.first()).toContainText("Quá hạn");
  await expect(page.getByRole("tab", { name: /Đến lượt tôi|Tổng quan|Hộp việc/ })).toHaveCount(0);
  await inbox.getByRole("button", { name: "Phân hệ", exact: true }).click();
  await expect(rows).toHaveCount(3);
  await inbox.getByRole("button", { name: "Tác vụ", exact: true }).click();
  await inbox.getByRole("searchbox").fill("nghiem thu may in");
  await expect(rows).toHaveCount(1);
  await inbox.getByRole("searchbox").clear();
  await inbox.getByRole("button", { name: "Danh sách", exact: true }).click();
  await rows.first().getByRole("button").click();
  await expect(page.getByRole("link", { name: "Mở chi tiết" })).toHaveAttribute("href", new RegExp("^/tasks/" + ticket.id + "[?]"));
  await expect(rows.nth(1)).toContainText("Tôi cần duyệt · Duyệt chi phí taxi");
  await page.keyboard.press("Escape");
  await inbox.getByRole("button", { name: "Bộ lọc" }).click();
  await page.getByRole("menuitem", { name: /Chờ tôi duyệt.*1/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Taxi cần tôi duyệt");
  await page.getByRole("button", { name: /^Việc cần làm/ }).click();
  await rows.getByRole("button", { name: /Kiểm tra máy in định kỳ/ }).click();
  await page.getByRole("link", { name: "Mở chi tiết" }).click();
  await expect(page).toHaveURL(new RegExp("/plans/" + plan.id + "[?]item=" + item.id + "&returnTo="), {timeout: 60000});
  await page.getByRole("dialog").getByRole("link", {name: "Về Bàn làm việc"}).click();
  await expect(page.getByRole("button", {name: /^Việc cần làm/})).toHaveAttribute("aria-pressed", "true");
  await rows.first().getByRole("button").click();
  await page.getByRole("link", { name: "Mở chi tiết" }).click();
  await expect(page).toHaveURL(new RegExp("/tasks/" + ticket.id + "[?]"), { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Nghiệm thu máy in", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("navigation", { name: "Truy cập nhanh" })).toHaveCount(0);
  await expect(inbox.getByRole("navigation", { name: "Góc nhìn hộp việc" })).toHaveCount(0);
  const participation = page.getByRole("button", { name: /^Việc đã tham gia/ });
  await participation.click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Taxi đã duyệt");
  await expect(rows.first()).toContainText("Đã duyệt");
  await participation.click();
  await expect(inbox.getByRole("button", { name: /^Tất cả.*7/ })).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(7);
  await expect(rows.filter({ hasText: "Nghiệm thu máy in" })).toHaveCount(1);
  await expect(rows.filter({ hasText: "Yêu cầu bị từ chối" })).toContainText("Đã kết thúc");
  await page.getByRole("button", { name: /^Việc khởi tạo/ }).click();
  await expect(rows).toHaveCount(2);
  await expect(inbox.getByRole("button", { name: /Taxi tôi gửi/ })).toContainText("Chờ Người duyệt thử · Duyệt chi phí taxi");
  await inbox.getByRole("button", { name: /Taxi tôi gửi/ }).click();
  await page.getByRole("link", { name: "Mở chi tiết" }).click();
  await expect(page).toHaveURL(/\/workflows\/\d+\?returnTo=/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Taxi tôi gửi", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Về Bàn làm việc" }).click();
  await expect(page.getByRole("button", { name: /^Việc khởi tạo/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /^Việc đã kết thúc/ }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Yêu cầu bị từ chối" })).toHaveCount(1);
  await expect(rows.filter({ hasText: "Taxi đã hủy" })).toHaveCount(1);
  await expect(inbox).not.toContainText("100%");
  await inbox.getByRole("button", { name: "Bộ lọc" }).click();
  await page.getByRole("menuitem", { name: /^Điều phối/ }).click();
  await expect(inbox.getByText("Phòng chờ phân công", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await rows.getByRole("button", { name: /Phòng chờ phân công/ }).click();
  await expect(page.getByRole("dialog", { name: "Phòng chờ phân công" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto("/?desk=overview");
  await expect(page.getByRole("tab", { name: "Tổng hợp" })).toHaveAttribute("aria-selected", "true");
  await expect(rows).toHaveCount(3);
  await page.goto("/?desk=inbox&inboxView=following");
  await expect(page.getByRole("button", { name: /^Việc khởi tạo/ })).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(2);
  await signAccount(context, sibling);
  await page.goto("/?desk=work&view=coordination");
  await expect(page.getByRole("button", { name: /^Việc cần làm/ })).toHaveAttribute("aria-pressed", "true");
  await expect(inbox.getByRole("listitem")).toHaveCount(0);
  await inbox.getByRole("button", { name: "Bộ lọc" }).click();
  await expect(page.getByRole("menuitem", { name: /^Điều phối/ })).toHaveCount(0);
});
