import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { parallelDiagram } from "../helpers/workflow-parallel";
import { signAccount } from "../helpers/account-fixture";
import { diagramStepNodes } from "../../src/lib/workflow-diagram";
const db = new PrismaClient();
const accounts: Record<string, Awaited<ReturnType<typeof db.tai_khoan.create>>> = {};
let graph: ReturnType<typeof parallelDiagram>;
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  const run = randomUUID().slice(0, 8);
  const company = await db.cong_ty.create({ data: { ten_cong_ty: `Parallel UI ${run}` } });
  const department = await db.phong_ban.create({ data: { company_id: company.id, ma_phong_ban: 'IT', ten_phong_ban: 'IT' } });
  for (const name of ['manager', 'requester', 'C', 'D', 'E']) {
    const person = await db.nhan_su.create({ data: { company_id: company.id, department_id: department.id, ho_ten: `Người ${name}`, tinh_trang_lam_viec: 'ACTIVE' } });
    const permissions = await db.quyen.findMany({ where: { OR: [
      { phan_he: 'WORKFLOW', hanh_dong: { in: name === 'manager' ? ['VIEW','MANAGE'] : ['VIEW','CREATE','EXECUTE','APPROVE'] } },
      ...(name === 'manager' ? [{ phan_he: { in: ['ACCOUNTS','ROLES'] }, hanh_dong: 'MANAGE' }] : []),
    ] } });
    const role = await db.vai_tro.create({ data: { company_id: company.id, ma_vai_tro: name, ten_vai_tro: name, danh_sach_quyen: { create: permissions.map(p=>({permission_id:p.id})) } } });
    accounts[name] = await db.tai_khoan.create({ data: { company_id: company.id, employee_id: person.id, ten_dang_nhap: `parallel-ui-${run}-${name}`, ten_hien_thi: name, mat_khau_bam: 'disabled', danh_sach_vai_tro: { create: { role_id: role.id } } } });
  }
  graph = parallelDiagram({ C: accounts.C.employee_id!, C2: accounts.C.employee_id!, D: accounts.D.employee_id!, E: accounts.E.employee_id!, F: accounts.E.employee_id! });
  const template = await db.mau_quy_trinh.create({ data: { company_id: company.id, ma: 'PARALLEL_UI', ten: 'Song song UI', tai_khoan_tao_id: accounts.manager.id, so_do: graph,
  } });
  await db.buoc_mau_quy_trinh.createMany({data: diagramStepNodes(graph).map((n,i)=>({company_id:company.id,mau_quy_trinh_id:template.id,thu_tu:i+1,ten:n.name,loai_buoc:n.kind,cach_chon_nguoi:n.employeeId ? 'SPECIFIC_EMPLOYEE' : 'REQUESTER',nguoi_chi_dinh_id:n.employeeId}))});
  await db.mau_quy_trinh.update({ where: { id: template.id }, data: { trang_thai: 'PUBLISHED', thoi_diem_phat_hanh: new Date() } });
});
test.afterAll(()=>db.$disconnect());
async function act(page: Page, label: string) {
  await page.getByRole('button',{name:label,exact:true}).click();
  await page.getByRole('region',{name:'Xác nhận thao tác'}).getByRole('button',{name:label,exact:true}).click();
  await expect(page.getByRole('region',{name:'Xác nhận thao tác'})).toHaveCount(0);
}

test('palette, split/join pairing and parallel simulation wait for all branches', async ({page}) => {
  await signAccount(page.context(), accounts.manager); await page.goto('/workflows');
  await page.getByRole('tab', {name: 'Mẫu quy trình', exact: true}).click();
  await page.getByRole('button', {name: /^Tạo mẫu(?: đầu tiên)?$/}).click();
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('input[type=file]').setInputFiles({name:'parallel.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'sdg-workflow-diagram',version:1,code:'PARALLEL_IMPORT',name:'Mô phỏng song song',description:'',diagram:graph}))});
  await expect(page.getByRole('button',{name:'Thêm khối Tách song song',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Thêm khối Chờ tất cả',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Chọn bước Tách song song',exact:true}).click();
  await expect(page.getByRole('combobox',{name:'Điểm chờ tất cả',exact:true})).toContainText('Chờ tất cả');
  await page.getByRole('button',{name:'Mô phỏng',exact:true}).click();
  const preview = page.getByRole('complementary',{name:'Mô phỏng',exact:true});
  await preview.getByRole('button',{name:'Sang B · B',exact:true}).click();
  await preview.getByRole('button',{name:'Sang split · Tách song song',exact:true}).click();
  for (const branch of ['C','D','E']) await expect(preview.getByRole('heading',{name:branch,exact:true})).toBeVisible();
  await preview.getByRole('region',{name:'Mô phỏng D',exact:true}).getByRole('button').click();
  await expect(preview.getByRole('status')).toContainText('1/3');
  await expect(preview.getByRole('heading',{name:'F',exact:true})).toHaveCount(0);
  await preview.getByRole('region',{name:'Mô phỏng E',exact:true}).getByRole('button').click();
  await preview.getByRole('region',{name:'Mô phỏng C',exact:true}).getByRole('button').click();
  await preview.getByRole('region',{name:'Mô phỏng C2',exact:true}).getByRole('button',{name:/Sang join/}).click();
  await expect(preview.getByRole('heading',{name:'F',exact:true})).toBeVisible();
  await page.screenshot({path:'outputs/workflow-parallel-20261130/editor.png',fullPage:true});
});

test('independent assignments, waiting progress, mobile layout and final F', async ({page}) => {
  test.setTimeout(120000);
  await signAccount(page.context(),accounts.requester);await page.goto('/workflows');
  await page.getByRole('button',{name:'Tạo hồ sơ',exact:true}).click();
  await page.getByLabel('Tiêu đề yêu cầu',{exact:true}).fill('Hồ sơ ba nhánh');
  await page.getByLabel('Nội dung yêu cầu',{exact:true}).fill('C, D, E làm độc lập; đủ ba nhánh mới tới F.');
  await page.getByRole('button',{name:'Lưu hồ sơ nháp',exact:true}).click();
  await expect(page).toHaveURL(/\/workflows\/\d+$/);const url=page.url();
  await act(page,'Gửi hồ sơ');await act(page,'Sang split');
  await expect(page.getByLabel('Các bước đang chạy song song')).toContainText('3 bước');
  await signAccount(page.context(),accounts.D);await page.goto('/workflows');
  await page.getByRole('button',{name:'Chờ tôi xử lý',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Hồ sơ ba nhánh',exact:true})).toBeVisible();
  await page.getByRole('link',{name:/Hồ sơ ba nhánh/}).click();
  await page.getByRole('link',{name:'Về hồ sơ chờ tôi xử lý'}).click();
  await expect(page.getByRole('button',{name:'Chờ tôi xử lý',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.goto(url);
  await expect(page.getByRole('region',{name:'Xử lý bước hiện tại'}).getByRole('heading',{name:'D',exact:true})).toBeVisible();
  await act(page,'Sang join');
  await expect(page.getByRole('region',{name:'Tiến trình hồ sơ'})).toContainText('Đã xong 1/3 nhánh');
  await signAccount(page.context(),accounts.C);await page.goto(url);await act(page,'Sang C2');await act(page,'Sang join');
  await expect(page.getByRole('region',{name:'Tiến trình hồ sơ'})).toContainText('Đã xong 2/3 nhánh');
  await page.screenshot({path:'outputs/workflow-parallel-20261130/waiting-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'outputs/workflow-parallel-20261130/waiting-mobile.png',fullPage:true});
  await signAccount(page.context(),accounts.E);await page.goto(url);await act(page,'Sang join');
  await expect(page.getByRole('region',{name:'Xử lý bước hiện tại'}).getByRole('heading',{name:'F',exact:true})).toBeVisible();
  await act(page,'Sang end');
  await expect(page.getByRole('region',{name:'Kết quả xử lý'})).toBeVisible();
});

test('chỉnh đúng đường nối, chèn bước và hoàn tác trên sơ đồ có nhiều nhánh', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signAccount(page.context(), accounts.manager);
  await page.goto('/workflows');
  await page.getByRole('tab', { name: 'Mẫu quy trình', exact: true }).click();
  await page.getByRole('button', { name: /^Tạo mẫu(?: đầu tiên)?$/ }).click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'parallel.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      format: 'sdg-workflow-diagram', version: 1, code: 'BRANCH_EDIT',
      name: 'Chỉnh nhánh', description: '', diagram: graph,
    })),
  });
  const canvas = page.getByRole('region', { name: 'Vùng vẽ sơ đồ' });
  const palette = page.getByRole('button', { name: 'Thêm khối Phê duyệt', exact: true });
  await expect(canvas.locator('[data-workflow-node]')).toHaveCount(graph.nodes.length);
  const canvasBounds = await canvas.evaluate(element => {
    const { height, x } = element.getBoundingClientRect();
    return { height, x };
  });
  expect(canvasBounds.height).toBeGreaterThan(680);
  expect(await palette.evaluate(element => element.getBoundingClientRect().x)).toBeLessThan(canvasBounds.x);
  await canvas.click({ button: 'right', position: { x: 8, y: 12 } });
  await page.getByRole('menuitem', { name: 'Xem vừa toàn sơ đồ' }).click();
  await expect(canvas.locator('[data-workflow-node="end"]')).toBeInViewport();
  await page.getByRole('button', { name: 'Thao tác với vùng vẽ' }).click();
  await page.getByRole('menuitem', { name: 'Xem ở 100%' }).click();
  const edge = canvas.locator('[data-workflow-edge="split-D"]');
  const sibling = canvas.locator('[data-workflow-edge="split-C"]');
  await edge.scrollIntoViewIfNeeded();
  await edge.focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Sửa đường nối' }).click();
  const inspector = page.getByLabel('Thuộc tính đường nối', { exact: true });
  await inspector.getByLabel('Nhãn đường nối', { exact: true }).fill('Hành chính');
  await expect(edge).toContainText('Hành chính');
  await expect(sibling).toContainText('Nhánh C');
  await edge.focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Chèn bước vào giữa' }).click();
  await expect(canvas.locator('[data-workflow-node]')).toHaveCount(graph.nodes.length + 1);
  await page.getByRole('button', { name: 'Hoàn tác', exact: true }).click();
  await expect(canvas.locator('[data-workflow-node]')).toHaveCount(graph.nodes.length);
  await expect(edge).toContainText('Hành chính');

  const node = canvas.getByRole('button', { name: 'Chọn bước D', exact: true });
  await node.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Sửa thuộc tính', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Tên bước', exact: true })).toHaveValue('D');
  await page.screenshot({ path: 'outputs/workflow-editor-ux/desktop.png' });

  await page.getByRole('button', { name: 'Đóng thuộc tính bước' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const add = page.getByRole('button', { name: 'Thêm khối', exact: true });
  await expect(add).toBeVisible();
  await add.click();
  await page.getByRole('menuitem', { name: 'Phê duyệt', exact: true }).click();
  await expect(canvas.locator('[data-workflow-node]')).toHaveCount(graph.nodes.length + 1);
  await expect(page.getByRole('button', { name: 'Lưu mẫu nháp' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Đóng thuộc tính bước' }).click();
  await node.click();
  await page.getByRole('button', { name: 'Thao tác với bước D', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Nối tới bước có sẵn' })).toBeInViewport();
  await page.screenshot({ path: 'outputs/workflow-editor-ux/mobile.png' });
});
