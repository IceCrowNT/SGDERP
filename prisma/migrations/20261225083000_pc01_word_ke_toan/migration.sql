BEGIN;

-- Mở đúng các lượt thẩm định tuần tự, giữ nguyên cột JSONB và liên kết trigger.
CREATE OR REPLACE FUNCTION hop_dong.kiem_tra_ban_phap_che() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    cap jsonb;
BEGIN
    IF ((NEW.buoc = 'THAM_DINH_PHAP_CHE' AND NEW.vai_tro = 'PHAP_CHE')
        OR (NEW.buoc IN ('KE_TOAN_TRUONG','TRUONG_PHONG_KE_TOAN') AND NEW.vai_tro = NEW.buoc)
        OR (NEW.buoc = 'THAM_DINH_LAI' AND (
            (NEW.vai_tro = 'PHAP_CHE' AND NEW.pham_vi_tham_dinh_lai IN ('PHAP_CHE','CA_HAI'))
            OR (NEW.vai_tro IN ('KE_TOAN_TRUONG','TRUONG_PHONG_KE_TOAN') AND NEW.pham_vi_tham_dinh_lai IN ('KE_TOAN','CA_HAI'))
        ))) IS NOT TRUE OR
       NEW.ban_tham_dinh->'issued' IS NULL THEN
        RAISE EXCEPTION 'Thiếu bản Word hoặc sai lượt thẩm định.' USING ERRCODE = '23514';
    END IF;
    FOREACH cap IN ARRAY ARRAY[NEW.ban_tham_dinh->'issued', NEW.ban_tham_dinh->'draft'] LOOP
        IF cap IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM hop_dong.tep_hop_dong w
            JOIN hop_dong.tep_hop_dong p ON p.hop_dong_id=w.hop_dong_id AND p.company_id=w.company_id
            WHERE w.hop_dong_id=NEW.hop_dong_id AND w.company_id=NEW.company_id
              AND w.id=(cap->>'sourceId')::integer AND p.id=(cap->>'pdfId')::integer
              AND w.loai_tep IN ('NGUON','LAM_VIEC') AND p.loai_tep='PDF_TRINH'
              AND w.loai_mime='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              AND p.loai_mime='application/pdf'
        ) THEN
            RAISE EXCEPTION 'Tệp thẩm định không thuộc hồ sơ.' USING ERRCODE = '23514';
        END IF;
    END LOOP;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION hop_dong.kiem_tra_y_kien() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
        RAISE EXCEPTION 'Không được chuyển phản hồi sang ý kiến khác.' USING ERRCODE = '23514';
    END IF;
    IF NEW.parent_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM hop_dong.y_kien_hop_dong y
        WHERE y.id = NEW.parent_id AND y.hop_dong_id = NEW.hop_dong_id AND y.company_id = NEW.company_id
    ) THEN
        RAISE EXCEPTION 'Phải có ý kiến trước khi trả lời.' USING ERRCODE = '23514';
    END IF;
    IF NEW.tep_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM hop_dong.phien_ban_hop_dong p
        WHERE p.id = NEW.phien_ban_id AND p.hop_dong_id = NEW.hop_dong_id AND p.company_id = NEW.company_id
            AND (p.tep_pdf_id = NEW.tep_id OR EXISTS (
                -- Chỉ người lập đang giữ lượt mới được neo lên bản Word sau thương thảo.
                -- Khóa PDF khớp pdfRequestId(khoa_luu_tru) trong contract-files.
                SELECT 1 FROM hop_dong.hop_dong h
                JOIN hop_dong.luot_xu_ly_hop_dong l ON l.hop_dong_id=h.id AND l.company_id=h.company_id
                JOIN hop_dong.tep_hop_dong w ON w.id=h.tep_lam_viec_id AND w.hop_dong_id=h.id AND w.company_id=h.company_id
                JOIN hop_dong.tep_hop_dong pdf ON pdf.hop_dong_id=h.id AND pdf.company_id=h.company_id
                CROSS JOIN LATERAL (SELECT encode(sha256(convert_to(w.khoa_luu_tru || ':pc01-pdf','UTF8')), 'hex') AS digest) k
                WHERE h.id=p.hop_dong_id AND h.company_id=p.company_id AND h.so_phien_ban_hien_tai=p.so_phien_ban
                  AND h.trang_thai='THUONG_THAO' AND l.buoc=h.trang_thai AND l.dot_xu_ly=h.dot_xu_ly
                  AND l.id=NEW.luot_xu_ly_id AND l.phien_ban_id=p.id AND l.vai_tro='NGUOI_LAP'
                  AND l.trang_thai='CHO_XU_LY' AND l.ket_thuc_luc IS NULL
                  AND l.tai_khoan_nhan_id=NEW.tai_khoan_tao_id AND l.nhan_su_nhan_id=NEW.nhan_su_tao_id
                  AND h.tai_khoan_lap_id=NEW.tai_khoan_tao_id AND h.nhan_su_lap_id=NEW.nhan_su_tao_id
                  AND pdf.id=NEW.tep_id AND pdf.loai_tep='PDF_TRINH'
                  AND pdf.ma_yeu_cau=(substr(digest,1,12)||'4'||substr(digest,14,3)||'a'||substr(digest,18,15))::uuid
            ) OR EXISTS (
                SELECT 1 FROM hop_dong.luot_xu_ly_hop_dong l
                JOIN hop_dong.luot_xu_ly_hop_dong t ON t.id = NEW.luot_xu_ly_id
                    AND t.company_id = l.company_id AND t.hop_dong_id = l.hop_dong_id
                    AND t.phien_ban_id = l.phien_ban_id AND t.dot_xu_ly = l.dot_xu_ly
                WHERE l.phien_ban_id = p.id AND l.hop_dong_id = p.hop_dong_id AND l.company_id = p.company_id
                  AND ((l.buoc = 'THAM_DINH_PHAP_CHE' AND l.vai_tro = 'PHAP_CHE')
                       OR (l.buoc IN ('KE_TOAN_TRUONG','TRUONG_PHONG_KE_TOAN') AND l.vai_tro = l.buoc)
                       OR (l.buoc = 'THAM_DINH_LAI' AND (
                           (l.vai_tro = 'PHAP_CHE' AND l.pham_vi_tham_dinh_lai IN ('PHAP_CHE','CA_HAI'))
                           OR (l.vai_tro IN ('KE_TOAN_TRUONG','TRUONG_PHONG_KE_TOAN') AND l.pham_vi_tham_dinh_lai IN ('KE_TOAN','CA_HAI'))
                       )))
                  AND (
                      (l.trang_thai = 'DA_XU_LY' AND (
                          l.quyet_dinh = 'DONG_Y' OR
                          (l.buoc <> 'THAM_DINH_LAI' AND l.quyet_dinh = 'TRA_BO_SUNG') OR
                          (l.buoc = 'THAM_DINH_LAI' AND l.quyet_dinh = 'YEU_CAU_SUA')
                      ))
                      OR (l.id = NEW.luot_xu_ly_id AND l.trang_thai IN ('CHO_XU_LY', 'CHO_NHOM')
                          AND l.ket_thuc_luc IS NULL AND l.tai_khoan_nhan_id = NEW.tai_khoan_tao_id
                          AND l.nhan_su_nhan_id = NEW.nhan_su_tao_id)
                  )
                  AND (l.ban_tham_dinh #>> '{draft,pdfId}')::integer = NEW.tep_id
            ) OR EXISTS (
                SELECT 1 FROM hop_dong.tep_hop_dong t
                WHERE t.id = NEW.tep_id AND t.phien_ban_id = p.id AND t.loai_tep = 'PHU_LUC'
            ))
    ) THEN
        RAISE EXCEPTION 'Tệp đánh dấu chưa thuộc phiên bản đang nhận xét.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

COMMIT;
