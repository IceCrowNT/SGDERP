import sharp from "sharp";
import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { signAccount } from "../helpers/account-fixture";
import { PrismaClient } from "@prisma/client";
test.setTimeout(90000);
const db = new PrismaClient();
const out=process.env.TASK_QA_OUTPUT||"outputs/task-review-20261125";
const fixture = JSON.parse(
  readFileSync(
    process.env.TASK_TEST_FIXTURES ||
      "outputs/task-implementation-20261120/browser-fixtures.json",
    "utf8",
  ),
);
test.beforeAll(() => {
  expect(new URL(process.env.DATABASE_URL!).pathname).toMatch(
    /^\/sdg_tasks_test_\d+$/,
  );
});
test.afterAll(() => db.$disconnect());
test("dashboard request, department assignment, evidence and acceptance across accounts", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await signAccount(context, fixture.accounts.requester);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Hộp việc cá nhân" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Giao việc", exact: true })).toHaveCount(0);
  const overview = page.getByRole("region", { name: "Hộp việc cá nhân" });
  await expect(overview.getByRole("button", { name: /^Cần tôi xử lý/ })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: /^Việc khởi tạo/ }).click();
  await expect(overview.getByRole("button", { name: "Bỏ lọc Việc khởi tạo" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("tab", { name: "Tổng hợp" }))
    .toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Lịch cá nhân" }).click();
  await page
    .getByRole("button", { name: "Giao việc", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Phiếu giao việc" });
  await expect(dialog.getByText("requester", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/^Thông tin thêm/)).toHaveCount(0);
  await expect(dialog.getByLabel(/^Bắt đầu/)).toHaveCount(0);
  const title = "Đổ mực máy in phòng Kinh doanh · " + Date.now();
  await dialog.getByLabel("Tiêu đề", { exact: true }).fill(title);
  await dialog
    .getByLabel("Nội dung", { exact: true })
    .fill("Kiểm tra luồng hỗ trợ trên trình duyệt");
  await dialog.getByRole("combobox", { name: "Giao cho", exact: true }).click();
  await page.getByRole("option", { name: "Phòng ban", exact: true }).click();
  await dialog
    .getByRole("combobox", { name: "Phòng nhận việc *", exact: true })
    .click();
  await page.getByRole("option", { name: "Phòng hỗ trợ", exact: true }).click();
  await expect(
    dialog.getByLabel("Hạn hoàn thành", { exact: true }),
  ).toHaveValue("");
  const photoRequired = dialog.getByRole("checkbox", { name: "Yêu cầu ảnh khi báo xong" });
  await expect(photoRequired).not.toBeChecked();
  await photoRequired.check();
  await dialog
    .getByRole("button", { name: "Gửi phiếu giao việc", exact: true })
    .click();
  await expect(page).toHaveURL(/\/tasks\/\d+\?returnTo=/, { timeout: 30000 });
  const progress = page.getByRole("list", { name: "Tiến trình công việc" });
  const current = progress.locator('[aria-current="step"]');
  await expect(current).toContainText("Chờ phân công");
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  const url = page.url();
  await page.reload();
  await page.getByRole("link", { name: "Về Bàn làm việc" }).click();
  await expect(page.getByRole("tab", { name: "Lịch cá nhân" }))
    .toHaveAttribute("aria-selected", "true");
  await signAccount(context, fixture.accounts.worker);
  await page.goto("/?desk=work");
  await page.getByRole("button", { name: /Thông báo/ }).click();
  await page.getByRole("link", { name: title, exact: true }).click();
  await expect(page.getByRole("link", { name: "Về Bàn làm việc" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(new URL(url).pathname);
  await page.getByRole("link", { name: "Về Bàn làm việc" }).click();
  await expect(page.getByRole("tab", { name: "Tổng hợp" }))
    .toHaveAttribute("aria-selected", "true");
  await page.goto(new URL(url).pathname);
  await expect(page.getByRole("link", { name: "Quay lại danh sách" })).toHaveAttribute("href", "/tasks");
  await expect(
    page.getByRole("button", { name: "Nhận việc", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button",{name:"Thao tác khác",exact:true}).click();
  await expect(page.getByRole("menuitem",{name:"Không thể nhận việc",exact:true})).toBeVisible();
  await page.keyboard.press("Escape");
  await signAccount(context, fixture.accounts.supportManager);
  await page.goto("/tasks/department");
  await page.getByRole("link").filter({ hasText: title }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("textbox", { name: /Ghi chú giao việc/ })
    .fill("Giao nhân viên phụ trách");
  await page
    .getByRole("combobox", { name: "Nhân viên được giao", exact: true })
    .click();
  await page.getByRole("option", { name: "worker2", exact: true }).click();
  await page.getByRole("dialog")
    .getByRole("button", { name: "Giao việc", exact: true })
    .click();
  await expect(
    page.getByText("Đã giao việc cho nhân viên", { exact: true }),
  ).toBeVisible();
  await expect(current).toContainText("worker2");
  await expect(page.getByRole("dialog").getByRole("button", { name: "Giao việc", exact: true })).toHaveCount(0);
  await page.goto(url);
  const changeRecipient = page.getByRole("button", { name: "Đổi người nhận", exact: true });
  await expect(current).toContainText("worker2");
  await expect(page.getByRole("combobox", { name: "Nhân viên được giao" })).toHaveCount(0);
  await page.getByRole("button", { name: "Thao tác khác" }).click();
  await page.getByRole("menuitem", { name: "Đổi người nhận" }).click();
  await page.getByRole("combobox", { name: "Nhân viên được giao" }).click();
  await expect(page.getByRole("option", { name: "worker2", exact: true })).toHaveCount(0);
  await page.getByRole("option", { name: "worker", exact: true }).click();
  await changeRecipient.click();
  await expect(page.getByText("Nhập lý do đổi người nhận.")).toBeVisible();
  await page.getByRole("textbox", { name: /Lý do đổi người nhận/ }).fill("Điều chỉnh theo lịch trực");
  await changeRecipient.click();
  await expect(changeRecipient).toHaveCount(0);
  await expect(current).toContainText("Chờ nhận");
  await expect(current).toContainText(/worker\b/);
  await expect(page).toHaveURL(url);
  await signAccount(context, fixture.accounts.worker);
  await page.goto(url);
  await page
    .getByRole("button", { name: "Nhận việc", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Gửi nghiệm thu", exact: true }),
  ).toBeVisible();
  await expect(current).toContainText(/Đang (thực hiện|làm)/);
  await progress.screenshot({ path: `${out}/progress-active-desktop.png` });
  await expect(page.getByRole("button", { name: "Gửi nghiệm thu", exact: true })).toBeDisabled();
  const camera = page.getByLabel("Chụp bằng camera sau");
  await expect(camera).toHaveAttribute("capture", "environment");
  await camera.setInputFiles({
    name: "evidence.png",
    mimeType: "image/png",
    buffer: await sharp({
      create: { width: 20, height: 20, channels: 3, background: "#248855" },
    })
      .png()
      .toBuffer(),
  });
  await expect(
    page.getByRole("link", { name: "evidence.png", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Gửi bằng chứng evidence.png", exact: true }),
  ).toBeChecked();
  await page
    .getByRole("button", { name: "Gửi nghiệm thu", exact: true })
    .click();
  await expect(current).toContainText("Chờ nghiệm thu");
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(progress).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `${out}/progress-review-mobile.png` });
  await page.setViewportSize({ width: 1280, height: 800 });
  await signAccount(context, fixture.accounts.requester);
  await page.goto(url);
  await page.getByRole("link", { name: "evidence.png", exact: true }).click();
  const preview = page.getByRole("dialog", { name: "evidence.png" });
  const previewImage = preview.getByRole("img", { name: "evidence.png" });
  await expect(previewImage).toBeVisible();
  await expect(previewImage).toHaveJSProperty("naturalWidth", 20);
  await expect(preview).toContainText("Lần báo xong 1");
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Nghiệm thu và đóng", exact: true })
    .click();
  await expect(current).toContainText("Hoàn thành");
  const timeline = page.getByRole("list", { name: "Dòng thời gian xử lý" });
  await expect(timeline).toBeHidden();
  const historyToggle = page.getByText("Lịch sử xử lý", { exact: true });
  await historyToggle.click();
  await expect(timeline.getByRole("listitem").first()).toContainText("Nghiệm thu");
  await expect(timeline.getByRole("listitem").last()).toContainText("Tạo phiếu giao việc");
  const assignment = timeline.getByRole("listitem").filter({ hasText: "Giao việc cho worker" });
  await expect(timeline.getByRole("listitem").filter({ hasText: "Đổi người nhận sang worker" })).toContainText("Điều chỉnh theo lịch trực");
  await expect(assignment).toContainText("Giao nhân viên phụ trách");
  await expect(assignment.locator("time")).toHaveAttribute("datetime", /T/);
  await timeline.getByRole("listitem").last().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/lich-su-xu-ly.png` });
  await historyToggle.click();
  await page.screenshot({
    path: `${out}/detail-desktop.png`,
    fullPage: true,
    caret: "initial",
  });
  await page.goto("/tasks");
  await expect(page.getByRole("link").filter({ hasText: title })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Công việc của tôi", exact: true }),
  ).toHaveCSS("font-size", "20px");
  await page.screenshot({
    path: `${out}/board-desktop.png`,
    fullPage: true,
    caret: "initial",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await expect(page.getByRole("button", { name: "Đổi giao diện", exact: true })).toHaveCount(0);
  await expect(page.locator("html")).toHaveClass(/light/);
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `${out}/detail-mobile.png`,
    fullPage: true,
    caret: "initial",
  });
  expect(errors).toEqual([]);
});
test("unauthorized account has no task access, form errors preserve content, notifications work", async ({
  page,
  context,
}) => {
  await signAccount(context, fixture.accounts.noRights);
  await page.goto("/tasks");
  await expect(page.getByRole("button", { name: "Giao việc", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: /^Thông báo/ }).click();
  await expect(page.getByText("Chưa có thông báo.", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alert").filter({hasText:/quyền|Phiên/})).toContainText(/quyền|Phiên/);
  await page.goto("/");
  await page.getByRole("tab", { name: "Tổng hợp" }).click();
  await expect(
    page.getByRole("button", { name: "Giao việc", exact: true }),
  ).toHaveCount(0);
  await signAccount(context, fixture.accounts.requester);
  await page.goto("/tasks");
  await page.getByRole("button", { name: /Thông báo/ }).click();
  await expect(
    page.getByRole("heading", { name: "Thông báo" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Giao việc", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Tiêu đề", { exact: true })
    .fill("Giữ nội dung khi lỗi");
  await dialog
    .getByLabel("Nội dung", { exact: true })
    .fill("Không chọn người hỗ trợ");
  await dialog
    .getByRole("button", { name: "Gửi phiếu giao việc", exact: true })
    .click();
  await expect(
    dialog.getByText("Chọn người hoặc phòng nhận việc", { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByLabel("Tiêu đề", { exact: true })).toHaveValue(
    "Giữ nội dung khi lỗi",
  );
  await page.screenshot({
    path: `${out}/form-error.png`,
    fullPage: true,
    caret: "initial",
  });
});
test("task permissions can be configured and HR manager is saved independently", async ({
  page,
  context,
}) => {
  // Reset only the isolated fixture: a prior interrupted run may have saved its first change.
  expect((await db.nhan_su.updateMany({where: {id: fixture.people.worker2.id, company_id: fixture.companyId}, data: {quan_ly_truc_tiep_id: fixture.people.supportManager.id}})).count).toBe(1);
  const role = await db.vai_tro.findFirstOrThrow({
    where: { company_id: fixture.companyId, ma_vai_tro: "TASK_TEST" },
  });
  const permissions = await db.quyen.findMany({
    where: { phan_he: { in: ["ROLES", "ACCOUNTS"] }, hanh_dong: "MANAGE" },
  });
  await db.vai_tro_quyen.createMany({
    data: permissions.map((p) => ({ role_id: role.id, permission_id: p.id })),
    skipDuplicates: true,
  });
  await signAccount(context, fixture.accounts.supportManager);
  await page.goto("/roles");
  await page.getByRole("link", { name: "Thêm vai trò", exact: true }).click();
  await page.getByRole("navigation", { name: "Phân hệ quyền" }).getByRole("button", { name: "Công việc", exact: true }).click();
  const code = "TASK_BROWSER_" + Date.now();
  await page.getByLabel("Mã vai trò", { exact: true }).fill(code);
  await page.getByLabel("Tên vai trò", { exact: true }).fill(code);
  for (const name of ["Xem công việc liên quan", "Nhận và thực hiện"])
    await page.getByRole("checkbox", { name, exact: true }).check();
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();
  await expect(page).toHaveURL(/\/roles$/);
  const created = await db.vai_tro.findFirstOrThrow({
    where: { company_id: fixture.companyId, ma_vai_tro: code },
    include: { danh_sach_quyen: { include: { quyen: true } } },
  });
  expect(
    created.danh_sach_quyen
      .filter((x) => x.quyen.phan_he === "SUPPORT_TASK")
      .map((x) => x.quyen.hanh_dong)
      .sort(),
  ).toEqual(["EXECUTE", "VIEW"]);
  await page.goto("/employees");
  await page.getByLabel("Tìm nhân sự", { exact: true }).fill("worker2");
  await page
    .getByRole("button", { name: "Xem hồ sơ worker2", exact: true })
    .click();
  await page.getByRole("button", { name: "Sửa hồ sơ", exact: true }).click();
  await page
    .getByRole("button", { name: "Xem / thay đổi", exact: true })
    .click();
  const manager = page.getByRole("combobox", {
    name: "Quản lý trực tiếp",
    exact: true,
  });
  await expect(manager).toContainText("supportManager");
  await manager.click();
  await page
    .getByRole("option", { name: "requestManager", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Lưu quản lý trực tiếp", exact: true })
    .click();
  await expect(manager).toContainText("requestManager");
  await expect
    .poll(
      async () =>
        (
          await db.nhan_su.findUniqueOrThrow({
            where: { id: fixture.people.worker2.id },
          })
        ).quan_ly_truc_tiep_id,
    )
    .toBe(fixture.people.requestManager.id);
  await manager.click();
  await page
    .getByRole("option", { name: "supportManager", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Lưu quản lý trực tiếp", exact: true })
    .click();
  await expect
    .poll(
      async () =>
        (
          await db.nhan_su.findUniqueOrThrow({
            where: { id: fixture.people.worker2.id },
          })
        ).quan_ly_truc_tiep_id,
    )
    .toBe(fixture.people.supportManager.id);
});

test("the header bell alerts once for a new task, honors sound preferences, and returns to the originating page", async ({
  page, context,
}) => {
  test.setTimeout(180000);
  const bell = (tab: Page) => tab.getByRole("button", { name: /^Thông báo/ });
  const newNotice = (tab: Page) => tab.locator("[data-sonner-toast]").filter({ hasText: "Chờ bạn nhận việc" });
  type AudioProbe = Window & { qaNoticeAudio?: AudioContext; qaNoticeSounds?: number; qaNoticeDuration?: number };
  const readSounds = (tab: Page) => tab.evaluate(() => (window as AudioProbe).qaNoticeSounds ?? 0);
  const savedUnread = () => db.thong_bao_cong_viec.count({
    where: { company_id: fixture.companyId, tai_khoan_nhan_id: fixture.accounts.worker.id, da_doc_luc: null },
  });
  // Stage each committed event precisely after the receiving tabs have established their inbox baseline.
  const sendTask = (title: string, late = false) => db.$transaction(async (tx) => {
    const task = await tx.cong_viec_ho_tro.create({
      data: {
        company_id: fixture.companyId, nguoi_yeu_cau_id: fixture.people.requester.id,
        tai_khoan_tao_id: fixture.accounts.requester.id, phong_nguoi_yeu_cau_id: fixture.requestDept.id,
        tieu_de: title, noi_dung: "Nhờ hỗ trợ kiểm tra máy in tại Phòng Kinh doanh.", hang_muc: "IT",
        loai_dich_nhan: "CA_NHAN", nguoi_duoc_yeu_cau_id: fixture.people.worker.id,
        phong_ho_tro_id: fixture.supportDept.id,
        che_do_nghiem_thu: "KHONG_CAN", nghiem_thu_bat_buoc: false,
        bat_dau_luc: new Date(Date.now() - 3600000), han_hoan_thanh: late ? new Date(Date.now() - 1000) : null,
        request_id: randomUUID(), request_hash: "notification-e2e",
      },
    });
    await tx.lich_su_cong_viec.create({
      data: {
        company_id: fixture.companyId, cong_viec_id: task.id, version: 1, hanh_dong: "TAO",
        tai_khoan_thao_tac_id: fixture.accounts.requester.id, nhan_su_thao_tac_id: fixture.people.requester.id,
        operation_id: randomUUID(), request_hash: "notification-e2e", ket_qua: { id: task.id },
      },
    });
    await tx.thong_bao_cong_viec.create({
      data: {
        company_id: fixture.companyId, cong_viec_id: task.id, version_su_kien: 1,
        tai_khoan_nhan_id: fixture.accounts.worker.id, loai: "YEU_CAU_MOI",
      },
    });
    return task.id;
  });
  const oldTitle = "Yêu cầu đã có trước khi mở Bàn làm việc · " + Date.now();
  await sendTask(oldTitle, true);
  await context.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const probe = window as AudioProbe;
      probe.qaNoticeAudio = this.context as AudioContext;
      probe.qaNoticeDuration = this.buffer?.duration;
      probe.qaNoticeSounds = (probe.qaNoticeSounds ?? 0) + 1;
      return start.apply(this, args);
    };
  });
  await signAccount(context, fixture.accounts.worker);
  await page.goto("/profile");
  const previousUnread = await savedUnread();
  await expect(bell(page)).toHaveAccessibleName(`Thông báo, ${previousUnread} chưa đọc`);
  await expect(newNotice(page)).toHaveCount(0);
  await expect(bell(page).locator("xpath=ancestor::header")).toHaveCount(1);
  await bell(page).click();
  const sound = page.getByRole("button", { name: "Âm báo", exact: true });
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  expect(await readSounds(page)).toBe(0);
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Escape");

  const silentTask = await sendTask("Kiểm tra kết nối máy in");
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(newNotice(page)).toContainText("Kiểm tra kết nối máy in", { timeout: 40000 });
  expect(await readSounds(page)).toBe(0);
  const card = newNotice(page);
  await card.hover();
  const bounds = (await card.boundingBox())!;
  await card.click({ position: { x: 8, y: bounds.height - 6 } });
  await expect(page).toHaveURL(new RegExp(`/tasks/${silentTask}\\?returnTo=`), { timeout: 20000 });
  expect((await db.cong_viec_ho_tro.findUniqueOrThrow({ where: { id: silentTask } })).trang_thai).toBe("CHO_NHAN");
  await page.getByRole("link", { name: "Về Hồ sơ của tôi", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect.poll(savedUnread).toBe(previousUnread);

  const otherTab = await context.newPage();
  await otherTab.goto("/tasks/department?search=m%C3%A1y+in");
  await expect(bell(otherTab)).toHaveAccessibleName(`Thông báo, ${previousUnread} chưa đọc`);
  await expect(newNotice(otherTab)).toHaveCount(0);
  // Headless Chromium reports both pages as visible. Model a background tab until reactivation.
  await otherTab.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });

  await page.bringToFront();
  await expect(bell(page)).toHaveAccessibleName(`Thông báo, ${previousUnread} chưa đọc`);
  await bell(page).click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => readSounds(page)).toBe(1);
  expect(await page.evaluate(() => (window as AudioProbe).qaNoticeDuration)).toBeCloseTo(1.64, 2);
  const sampleNotes = await readSounds(page);
  await page.keyboard.press("Escape");
  await page.evaluate(() => (window as AudioProbe).qaNoticeAudio!.suspend());
  await expect.poll(() => page.evaluate(() => (window as AudioProbe).qaNoticeAudio?.state)).toBe("suspended");

  const title = "Đổ mực máy in tại Phòng Kinh doanh · " + Date.now();
  const audibleTask = await sendTask(title);
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(newNotice(page)).toContainText(title, { timeout: 40000 });
  await expect.poll(() => readSounds(page)).toBe(sampleNotes + 1);
  const toastStyle = await newNotice(page).evaluate(el => ({
    background: getComputedStyle(el).backgroundColor,
    text: getComputedStyle(el).color,
  }));
  expect(toastStyle.background).not.toBe("rgba(0, 0, 0, 0)");
  expect(toastStyle.text).not.toBe(toastStyle.background);
  const header = await bell(page).locator("xpath=ancestor::header").boundingBox();
  await expect.poll(async () => (await newNotice(page).boundingBox())?.y).toBeGreaterThanOrEqual(header!.y + header!.height);
  await page.screenshot({ path: `${out}/chuong-thong-bao-moi.png`, animations: "disabled" });
  await newNotice(page).locator("[data-close-button]").click();
  await expect(newNotice(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/profile$/);
  await expect.poll(savedUnread).toBe(previousUnread + 1);
  await otherTab.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await otherTab.bringToFront();
  await otherTab.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(bell(otherTab)).toHaveAccessibleName(`Thông báo, ${previousUnread + 1} chưa đọc`);
  await expect(newNotice(otherTab)).toHaveCount(0);
  expect(await readSounds(otherTab)).toBe(0);
  await otherTab.setViewportSize({ width: 320, height: 740 });
  const controls = await Promise.all([
    otherTab.getByRole("link", { name: "Sao Đỏ Group — Bàn làm việc" }).boundingBox(),
    bell(otherTab).boundingBox(),
    otherTab.getByRole("button", { name: "Menu tài khoản" }).boundingBox(),
  ]);
  for (const rect of controls) {
    expect(rect).toBeTruthy();
    expect(rect!.x).toBeGreaterThanOrEqual(0);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(320);
  }
  expect(controls[0]!.x + controls[0]!.width).toBeLessThanOrEqual(controls[1]!.x);
  expect(controls[1]!.x + controls[1]!.width).toBeLessThanOrEqual(controls[2]!.x);
  await bell(otherTab).click();
  const popover = otherTab.getByRole("dialog", { name: "Thông báo", exact: true });
  const filters = popover.getByRole("group", { name: "Lọc thông báo" });
  await expect(filters.getByRole("button")).toHaveText(["Tất cả", "Việc mới", "Sắp đến hạn", "Quá hạn"]);
  await expect(filters.getByRole("button", { pressed: true })).toHaveText("Tất cả");
  await expect(popover.getByRole("link", { name: title, exact: true })).toBeVisible();
  expect(await popover.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await otherTab.setViewportSize({ width: 390, height: 844 });
  await expect(otherTab.getByRole("button", { name: "Âm báo", exact: true })).toHaveAttribute("aria-pressed", "true");
  await otherTab.screenshot({ path: `${out}/chuong-dien-thoai.png`, animations: "disabled" });
  const upcoming = filters.getByRole("button", { name: "Sắp đến hạn" });
  await upcoming.focus();
  await upcoming.press("Enter");
  const current = popover.getByRole("link", { name: oldTitle, exact: true });
  await expect(popover.getByText("Không có việc sắp đến hạn.")).toBeVisible();
  await expect(upcoming).toHaveAttribute("aria-pressed", "true");
  await expect(popover.getByRole("button", { name: "Đánh dấu tất cả đã đọc" })).toHaveCount(0);
  await otherTab.setViewportSize({ width: 1280, height: 800 });
  await otherTab.emulateMedia({ colorScheme: "dark" });
  const late = filters.getByRole("button", { name: "Quá hạn" });
  await late.press("Space");
  await expect(late).toHaveAttribute("aria-pressed", "true");
  await expect(current).toBeVisible();
  expect(await popover.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await popover.screenshot({ path: `${out}/chuong-qua-han.png`, animations: "disabled" });
  await otherTab.setViewportSize({ width: 390, height: 844 });
  await otherTab.getByRole("button", { name: "Việc mới", exact: true }).click();
  const inboxLink = otherTab.getByRole("link", { name: title, exact: true });
  await expect(inboxLink).toHaveCount(1);
  await expect(otherTab.getByRole("listitem").filter({ has: inboxLink })).toContainText("Chờ bạn nhận việc");
  await inboxLink.click();
  await expect(otherTab).toHaveURL(new RegExp(`/tasks/${audibleTask}\\?returnTo=`));
  await otherTab.getByRole("link", { name: /Quay lại danh sách|Về [Vv]iệc phòng ban/ }).click();
  await expect(otherTab).toHaveURL(/\/tasks\/department\?/);
  expect(new URL(otherTab.url()).searchParams.get("search")).toBe("máy in");
  await expect.poll(savedUnread).toBe(previousUnread);

  await otherTab.goto("/?desk=ai&aiChat=new");
  await bell(otherTab).click();
  const fromChat = otherTab.getByRole("link", { name: title, exact: true });
  await expect(fromChat).toHaveAttribute("href", `/?desk=ai&aiChat=new&aiTask=${audibleTask}`);
  await otherTab.evaluate(() => {
    window.addEventListener("sdg:before-open-task-notification", event => event.preventDefault(), { once: true });
  });
  await fromChat.click();
  await expect(bell(otherTab)).toHaveAttribute("aria-expanded", "false");
  expect(new URL(otherTab.url()).searchParams.has("aiTask")).toBe(false);
  await bell(otherTab).click();
  await fromChat.click();
  await expect(otherTab).toHaveURL(new RegExp(`aiTask=${audibleTask}(&|$)`));
  expect(new URL(otherTab.url()).searchParams.get("aiChat")).toBe("new");
  await bell(otherTab).click();
  await otherTab.getByRole("button", { name: "Tất cả", exact: true }).click();
  await otherTab.getByRole("button", { name: "Đánh dấu tất cả đã đọc", exact: true }).click();
  await expect.poll(savedUnread).toBe(0);

  await otherTab.getByRole("button", { name: "Âm báo", exact: true }).click();
  await expect(otherTab.getByRole("button", { name: "Âm báo", exact: true })).toHaveAttribute("aria-pressed", "false");
  await signAccount(context, fixture.accounts.requester);
  await otherTab.goto("/profile");
  await bell(otherTab).click();
  await expect(otherTab.getByRole("button", { name: "Âm báo", exact: true })).toHaveAttribute("aria-pressed", "true");
  await otherTab.close();
});

test("tự giao việc hiện thông báo nhận việc ngay khi gửi", async ({ page, context }) => {
  const title = "Tự giao việc " + randomUUID();
  await signAccount(context, fixture.accounts.requester);
  await page.goto("/?desk=calendar");
  await page.getByRole("button", { name: "Giao việc", exact: true }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Tiêu đề", { exact: true }).fill(title);
  await form.getByLabel("Nội dung", { exact: true }).fill("Kiểm tra thông báo khi tự giao.");
  await form.getByRole("combobox", { name: "Người nhận việc *", exact: true }).click();
  await page.getByRole("option", { name: "requester", exact: true }).click();
  await form.getByRole("button", { name: "Gửi phiếu giao việc", exact: true }).click();
  const alert = page.locator("[data-sonner-toast]").filter({ hasText: title });
  await expect(alert).toContainText("Chờ bạn nhận việc", { timeout: 10000 });
  const openTask = alert.getByRole("button", { name: "Mở công việc" });
  await openTask.focus();
  await page.keyboard.press("Enter");
  const task = await db.cong_viec_ho_tro.findFirstOrThrow({ where: { company_id: fixture.companyId, tieu_de: title } });
  await expect.poll(() => db.thong_bao_cong_viec.count({ where: {
    cong_viec_id: task.id, tai_khoan_nhan_id: fixture.accounts.requester.id, da_doc_luc: null,
  } })).toBe(0);
  await page.getByRole("button", { name: /^Thông báo/ }).click();
  await expect(page.getByRole("link", { name: title, exact: true })).toHaveCount(1);
});
