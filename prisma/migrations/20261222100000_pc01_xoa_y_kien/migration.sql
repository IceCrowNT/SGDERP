-- Giữ nguyên bản ghi gốc để hoàn tác trong lượt, giữ cả phản hồi và dấu vết xử lý.
ALTER TABLE hop_dong.y_kien_hop_dong
    DROP CONSTRAINT hd_yk_trang_thai,
    ADD CONSTRAINT hd_yk_trang_thai CHECK (
        (trang_thai IN ('MO', 'DA_XOA') AND parent_id IS NULL AND tai_khoan_xac_nhan_id IS NULL AND xac_nhan_luc IS NULL)
        OR (trang_thai = 'DA_XU_LY' AND parent_id IS NULL AND tai_khoan_xac_nhan_id IS NOT NULL AND xac_nhan_luc IS NOT NULL)
        OR (trang_thai = 'PHAN_HOI' AND parent_id IS NOT NULL AND tai_khoan_xac_nhan_id IS NULL AND xac_nhan_luc IS NULL)
    );
