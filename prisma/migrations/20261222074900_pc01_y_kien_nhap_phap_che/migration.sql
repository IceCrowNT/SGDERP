-- Trước bàn giao, chỉ người xử lý đúng lượt được neo ý kiến trên PDF nháp hiện hành.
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
                SELECT 1 FROM hop_dong.luot_xu_ly_hop_dong l
                WHERE l.phien_ban_id = p.id AND l.hop_dong_id = p.hop_dong_id AND l.company_id = p.company_id
                  AND l.buoc = 'THAM_DINH_PHAP_CHE' AND l.vai_tro = 'PHAP_CHE'
                  AND (
                      (l.trang_thai = 'DA_XU_LY' AND l.quyet_dinh IN ('DONG_Y', 'TRA_BO_SUNG'))
                      OR (l.id = NEW.luot_xu_ly_id AND l.trang_thai IN ('CHO_XU_LY', 'CHO_NHOM')
                          AND l.ket_thuc_luc IS NULL AND l.tai_khoan_nhan_id = NEW.tai_khoan_tao_id
                          AND l.nhan_su_nhan_id = NEW.nhan_su_tao_id)
                  )
                  AND (l.ban_phap_che #>> '{draft,pdfId}')::integer = NEW.tep_id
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
