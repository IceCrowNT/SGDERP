BEGIN;

INSERT INTO phan_quyen.quyen (phan_he, hanh_dong, ten_quyen, pham_vi, updated_at)
VALUES
  ('PAYMENT_CREATE', 'MANAGE', 'Tạo ĐNTT', 'ALL', now()),
  ('PAYMENT_VIEW_ALL', 'VIEW', 'Xem toàn bộ ĐNTT', 'ALL', now())
ON CONFLICT (phan_he, hanh_dong) DO NOTHING;

-- Chỉ cấp quyền tạo một lần. Các vai trò tiếp nhận cũ tiếp tục đọc đúng hồ sơ cũ.
WITH assigned AS (
  INSERT INTO phan_quyen.vai_tro_quyen (role_id, permission_id)
  SELECT r.id, p.id
  FROM phan_quyen.vai_tro r
  JOIN phan_quyen.quyen p ON p.phan_he = 'PAYMENT_CREATE' AND p.hanh_dong = 'MANAGE' AND p.pham_vi = 'ALL'
  WHERE r.ma_vai_tro = 'DEFAULT'
  ON CONFLICT DO NOTHING
  RETURNING role_id
), changed AS (
  UPDATE phan_quyen.vai_tro SET updated_at = now()
  WHERE id IN (SELECT role_id FROM assigned)
  RETURNING id, company_id, ten_vai_tro
)
INSERT INTO he_thong.nhat_ky_hoat_dong
  (company_id, ten_dang_nhap, ho_ten, phan_he, hanh_dong, doi_tuong_id, ten_doi_tuong, mo_ta, du_lieu_moi)
SELECT company_id, 'migration', 'Hệ thống', 'ROLE', 'UPDATE', id::text, ten_vai_tro,
       'Cấp quyền tạo ĐNTT cho vai trò DEFAULT', '{"PAYMENT_CREATE":"MANAGE"}'::jsonb
FROM changed;

COMMIT;
