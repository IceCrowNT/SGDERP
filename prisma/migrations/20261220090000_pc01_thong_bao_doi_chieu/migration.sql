BEGIN;
SET LOCAL lock_timeout = '10s';

-- Giữ cùng nguồn HOP_DONG để cả hai loại thông báo đều nằm ngoài chat.
ALTER TABLE cong_viec.thong_bao_cong_viec
  ADD COLUMN bao_cao_doi_chieu_id INTEGER,
  ADD CONSTRAINT hd_thong_bao_doi_chieu_check
    CHECK (bao_cao_doi_chieu_id IS NULL OR hop_dong_id IS NOT NULL),
  ADD CONSTRAINT hd_thong_bao_doi_chieu_fk
    FOREIGN KEY (bao_cao_doi_chieu_id, hop_dong_id, company_id)
    REFERENCES hop_dong.tep_hop_dong(id, hop_dong_id, company_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Một việc đang chờ cho mỗi hồ sơ. Mỗi báo cáo có thông báo chỉ xem riêng,
-- kể cả khi cùng người còn giữ lượt xử lý hoặc kiêm cả hai cấp Kế toán.
DROP INDEX cong_viec.hd_thong_bao_nguoi_nhan;
CREATE UNIQUE INDEX hd_thong_bao_nguoi_nhan
  ON cong_viec.thong_bao_cong_viec(hop_dong_id, tai_khoan_nhan_id)
  WHERE hop_dong_id IS NOT NULL AND bao_cao_doi_chieu_id IS NULL;
CREATE UNIQUE INDEX hd_thong_bao_doi_chieu_nguoi_nhan
  ON cong_viec.thong_bao_cong_viec(bao_cao_doi_chieu_id, tai_khoan_nhan_id);

COMMIT;
