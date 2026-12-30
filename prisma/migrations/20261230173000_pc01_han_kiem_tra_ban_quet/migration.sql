BEGIN;

-- Giữ nguyên cấu hình cũ có 11 bước. ERP dùng 2 ngày nếu phiên bản chưa có CHO_LUU_TRU.
ALTER TABLE "hop_dong"."cau_hinh_han_hop_dong" DROP CONSTRAINT "hd_han_day_du";
ALTER TABLE "hop_dong"."cau_hinh_han_hop_dong" ADD CONSTRAINT "hd_han_day_du" CHECK (
    jsonb_typeof(so_ngay_tung_buoc) = 'object'
    AND so_ngay_tung_buoc ?& ARRAY['CHO_TRUONG_BO_PHAN', 'CHO_TRUONG_PHONG', 'CHO_DUYET_KHDT', 'CHO_DUYET_BQLDA', 'THAM_DINH_PHAP_CHE', 'KE_TOAN_TRUONG', 'TRUONG_PHONG_KE_TOAN', 'LAI_PHAP_CHE', 'LAI_KE_TOAN_TRUONG', 'LAI_TRUONG_PHONG_KE_TOAN', 'DUYET_DONG_THOI']
    AND so_ngay_tung_buoc - ARRAY['CHO_LUU_TRU', 'CHO_TRUONG_BO_PHAN', 'CHO_TRUONG_PHONG', 'CHO_DUYET_KHDT', 'CHO_DUYET_BQLDA', 'THAM_DINH_PHAP_CHE', 'KE_TOAN_TRUONG', 'TRUONG_PHONG_KE_TOAN', 'LAI_PHAP_CHE', 'LAI_KE_TOAN_TRUONG', 'LAI_TRUONG_PHONG_KE_TOAN', 'DUYET_DONG_THOI'] = '{}'::jsonb
    AND NOT jsonb_path_exists(so_ngay_tung_buoc, '$.* ? (@.type() != "number" || @ < 1 || @ > 32767 || @ != @.floor())')
);

COMMIT;
