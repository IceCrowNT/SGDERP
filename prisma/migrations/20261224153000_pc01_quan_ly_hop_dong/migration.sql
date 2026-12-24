-- Chỉ bổ sung danh mục, giữ nguyên mọi quyền đã cấp.
INSERT INTO phan_quyen.quyen (phan_he, hanh_dong, ten_quyen, pham_vi, updated_at)
VALUES ('CONTRACT', 'MANAGE', 'Quản lý hợp đồng', 'ALL', now())
ON CONFLICT (phan_he, hanh_dong) DO NOTHING;
