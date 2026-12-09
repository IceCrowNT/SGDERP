/* eslint-disable @typescript-eslint/no-require-imports -- Exercise the server page with real PostgreSQL/auth and an isolated request cookie. */
const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const { renderToStaticMarkup } = require('react-dom/server');
const Module = require('node:module');
assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/sdg_assets_test_\d+$/);
const request = new AsyncLocalStorage(), originalLoad = Module._load;
Module._load = function(name, ...args) {
  if (name === 'next/headers') return { cookies: async () => ({ get: () => request.getStore() ? { value: request.getStore() } : undefined }) };
  const loaded = originalLoad.call(this, name, ...args);
  return name === 'next/navigation' ? { ...loaded, useSearchParams: () => new URLSearchParams() } : loaded;
};
const { db } = require('../../src/lib/db.ts');
const { createSessionToken } = require('../../src/lib/session-token.ts');
const Page = require('../../src/app/(dashboard)/asset-management/page.tsx').default;
const Preview = require('../../src/app/(dashboard)/asset-management/[preview]/page.tsx').default;
const accounts = {};

async function html(account, render = Page) {
  const token = account ? await createSessionToken({ userId: account.id, companyId: account.company_id, sessionVersion: account.phien_ban_dang_nhap }) : undefined;
  return request.run(token, async () => renderToStaticMarkup(await render()));
}
before(async () => {
  const run = randomUUID().slice(0, 8);
  const company = await db.cong_ty.create({ data: { ten_cong_ty: `Overview ${run}` } });
  const empty = await db.cong_ty.create({ data: { ten_cong_ty: `Empty ${run}` } });
  const perms = await db.quyen.findMany({ where: { phan_he: { in: ['ASSETS', 'INVENTORY', 'DOCUMENTS'] }, hanh_dong: 'VIEW' } });
  assert.equal(perms.length, 3);
  for (const [name, modules] of Object.entries({ assets: ['ASSETS'], inventory: ['INVENTORY'], both: ['ASSETS', 'INVENTORY', 'DOCUMENTS'], none: [], empty: ['ASSETS', 'INVENTORY'] })) {
    const company_id = name === 'empty' ? empty.id : company.id;
    const role = await db.vai_tro.create({ data: { company_id, ma_vai_tro: name, ten_vai_tro: name, danh_sach_quyen: { create: perms.filter(p => modules.includes(p.phan_he)).map(p => ({ permission_id: p.id })) } } });
    accounts[name] = await db.tai_khoan.create({ data: { company_id, ten_dang_nhap: `overview-${run}-${name}`, ten_hien_thi: name, mat_khau_bam: 'disabled', danh_sach_vai_tro: { create: { role_id: role.id } } } });
  }
  for (let i = 0; i < 7; i++) {
    const type = await db.loai_tai_san.create({ data: { company_id: company.id, ma_loai: `OV${i}`, ten_loai: `Loại ${i}` } });
    for (let j = 0; j <= i; j++) {
      await db.tai_san.create({ data: { company_id: company.id, loai_tai_san_id: type.id, ten_tai_san: `Thiết bị ${i}-${j}`, tinh_trang: j === 0 ? 'HONG' : 'BINH_THUONG', updated_at: new Date(Date.UTC(2026, 0, i + 1, j)) } });
    }
  }
  // Active-item counts match the destination list, excluding inactive entries.
  for (const hang_muc of ['TIEU_HAO', 'PHU_KIEN']) {
    const type = await db.loai_vat_tu.create({ data: { company_id: company.id, ma_loai: hang_muc, ten_loai: hang_muc, hang_muc } });
    for (const dang_su_dung of [true, false]) await db.mat_hang_vat_tu.create({ data: { company_id: company.id, loai_vat_tu_id: type.id, ten_mat_hang: `Vật tư ${dang_su_dung}`, don_vi_tinh: 'cái', dang_su_dung } });
  }
});
after(async () => db.$disconnect());

test('no session redirects and no permission reveals neither counts nor names', async () => {
  await assert.rejects(() => html(null), /NEXT_REDIRECT/);
  const page = await html(accounts.none);
  assert(page.includes('Không thể truy cập tài sản và vật tư')); assert(!page.includes('Hạng mục quản lý')); assert(!page.includes('Thiết bị'));
});
test('asset-only overview offers search and total without the old detail panels', async () => {
  const page = await html(accounts.assets);
  assert(page.includes('>28</span>'));
  assert(page.includes('aria-label="Tìm mã, tên tài sản hoặc vật tư"'));
  for (const heading of ['Tài sản theo loại', 'Cần rà soát', 'Tài sản vừa cập nhật']) {
    assert(!page.includes(heading));
  }
  assert(page.includes('href="/assets"'));
  assert(!page.includes('href="/inventory')); assert(!page.includes('href="/documents'));
});
test('inventory-only permission reveals two active catalog counts and no asset details', async () => {
  const page = await html(accounts.inventory);
  assert(page.includes('aria-label="Vật tư tiêu hao"')); assert(page.includes('aria-label="Phụ kiện"'));
  assert.equal((page.match(/text-3xl font-semibold tabular-nums">1<\/span>/g) || []).length, 2);
  assert(!page.includes('href="/assets"')); assert(!page.includes('asset-distribution')); assert(!page.includes('Thiết bị'));
});
test('combined permissions show all categories and counts respect company scope', async () => {
  const page = await html(accounts.both);
  assert(page.includes('aria-label="Tài sản"')); assert(page.includes('aria-label="Vật tư tiêu hao"')); assert(page.includes('aria-label="Phụ kiện"'));
  assert(page.includes('aria-label="Tài liệu"')); assert(page.includes('>Hợp đồng<'));
  assert(page.includes('>License<'));
  for (const slug of ['contracts', 'licenses']) assert(page.includes(`href="/asset-management/${slug}"`));
  assert.equal((page.match(/>Sắp có · Xem minh họa</g) || []).length, 2);
  assert(page.includes('>28</span>'));
  const other = await html(accounts.empty);
  assert(!other.includes('Thiết bị 6-6')); assert(!other.includes('>28</span>'));
  assert.equal((other.match(/text-3xl font-semibold tabular-nums">0<\/span>/g) || []).length, 3);
});

test('direct preview URLs require overview access and serve the matching sample list', async () => {
  for (const [slug, title] of [['contracts', 'Hợp đồng'], ['licenses', 'License']]) {
    const render = () => Preview({ params: Promise.resolve({ preview: slug }) });
    await assert.rejects(() => html(null, render), /NEXT_REDIRECT/);
    assert(!(await html(accounts.none, render)).includes('Dữ liệu minh họa'));
    const page = await html(accounts.inventory, render);
    assert(page.includes('Dữ liệu minh họa'));
    assert(page.includes(`aria-label="${title}"`));
    assert(page.includes('href="/asset-management"'));
  }
});
