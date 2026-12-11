BEGIN;

ALTER TABLE ke_toan.de_nghi_ke_toan DROP CONSTRAINT dntt_trang_thai,
  ADD CONSTRAINT dntt_trang_thai CHECK (
    (trang_thai = 'NHAP' AND lan_trinh = 0 AND gui_luc IS NULL) OR
    (trang_thai IN ('CHO_KIEM_TRA', 'TRUONG_PHONG', 'KE_TOAN', 'KE_TOAN_TRUONG',
                    'GIAM_DOC_TAI_CHINH', 'GIAM_DOC', 'DA_DUYET', 'BO_SUNG')
     AND lan_trinh > 0 AND gui_luc IS NOT NULL));

INSERT INTO phan_quyen.quyen (phan_he, hanh_dong, ten_quyen, pham_vi, updated_at)
VALUES ('PAYMENT_CFO', 'MANAGE', 'Duyệt ĐNTT · Giám Đốc Tài Chính', 'ALL', now())
ON CONFLICT (phan_he, hanh_dong) DO NOTHING;

COMMIT;
