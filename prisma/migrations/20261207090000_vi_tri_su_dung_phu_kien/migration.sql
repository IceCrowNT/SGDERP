BEGIN;
-- The usage location belongs to the original checkout. It does not affect stock.
ALTER TABLE vat_tu.giao_dich_vat_tu
  ADD COLUMN vi_tri_su_dung_id INTEGER,
  ADD FOREIGN KEY (vi_tri_su_dung_id, company_id) REFERENCES chung.vi_tri(id, company_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT phu_kien_vi_tri_su_dung CHECK (
    vi_tri_su_dung_id IS NULL OR (loai_giao_dich='CAP_PHAT' AND vi_tri_xuat_id IS NOT NULL)
  );
ALTER TABLE vat_tu.giao_dich_vat_tu DROP CONSTRAINT giao_dich_vat_tu_truong;
ALTER TABLE vat_tu.giao_dich_vat_tu ADD CONSTRAINT giao_dich_vat_tu_truong CHECK (
  (loai_giao_dich='DAO_GIAO_DICH' AND dao_giao_dich_id IS NOT NULL)
  OR (dao_giao_dich_id IS NULL AND (
    (loai_giao_dich IN ('TON_DAU','NHAP','DIEU_CHINH_TANG') AND vi_tri_xuat_id IS NULL AND nhan_su_nhan_id IS NULL AND phong_ban_nhan_id IS NULL AND cap_phat_goc_id IS NULL)
    OR (loai_giao_dich='DIEU_CHINH_GIAM' AND vi_tri_nhap_id IS NULL AND nhan_su_nhan_id IS NULL AND phong_ban_nhan_id IS NULL AND cap_phat_goc_id IS NULL)
    OR (loai_giao_dich='CHUYEN_NOI_GIU' AND vi_tri_xuat_id IS NOT NULL AND vi_tri_nhap_id IS NOT NULL AND vi_tri_xuat_id<>vi_tri_nhap_id AND nhan_su_nhan_id IS NULL AND phong_ban_nhan_id IS NULL AND cap_phat_goc_id IS NULL)
    OR (loai_giao_dich='CAP_PHAT' AND vi_tri_nhap_id IS NULL AND num_nonnulls(nhan_su_nhan_id,phong_ban_nhan_id) BETWEEN (CASE WHEN vi_tri_xuat_id IS NULL THEN 1 ELSE 0 END) AND 1 AND cap_phat_goc_id IS NULL)
    OR (loai_giao_dich IN ('THU_HOI','GIAM_DANG_CAP') AND cap_phat_goc_id IS NOT NULL AND vi_tri_xuat_id IS NULL AND num_nonnulls(nhan_su_nhan_id,phong_ban_nhan_id)<=1 AND ((loai_giao_dich='THU_HOI' AND vi_tri_nhap_id IS NOT NULL) OR (loai_giao_dich='GIAM_DANG_CAP' AND vi_tri_nhap_id IS NULL)))
  ))
);
COMMIT;
