BEGIN;
SET LOCAL lock_timeout = '10s';

-- Giữ nguyên DA_HUY cho xử lý sau khi bàn giao bản ký.
ALTER TABLE hop_dong.hop_dong
    DROP CONSTRAINT hd_trang_thai_hop_le,
    ADD CONSTRAINT hd_trang_thai_hop_le CHECK (trang_thai IN (
        'NHAP', 'CHO_TRUONG_BO_PHAN', 'CHO_TRUONG_PHONG', 'BO_SUNG',
        'CHO_DUYET_KHDT', 'CHO_DUYET_BQLDA',
        'THAM_DINH_PHAP_CHE', 'KE_TOAN_TRUONG', 'TRUONG_PHONG_KE_TOAN',
        'THUONG_THAO', 'THAM_DINH_LAI', 'DUYET_DONG_THOI', 'CHO_KY_NHAY',
        'CHO_BAN_QUET', 'CHO_LUU_TRU', 'CHO_XAC_NHAN_LAI', 'HOAN_THANH', 'DA_HUY',
        'DA_CAT', 'DA_DUNG'
    ));

COMMIT;
