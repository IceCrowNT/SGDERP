-- Cho phép cùng cơ chế cấp và nộp Word ở các lượt thẩm định Pháp chế.
-- Phiếu Pháp chế của đợt đồng duyệt vẫn không mang bản Word riêng.
CREATE OR REPLACE FUNCTION hop_dong.kiem_tra_ban_phap_che() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    cap jsonb;
BEGIN
    IF NEW.vai_tro <> 'PHAP_CHE' OR
       NEW.buoc NOT IN ('THAM_DINH_PHAP_CHE', 'THAM_DINH_LAI') OR
       (NEW.buoc = 'THAM_DINH_LAI' AND COALESCE(NEW.pham_vi_tham_dinh_lai, '') NOT IN ('PHAP_CHE', 'CA_HAI')) OR
       NEW.ban_phap_che->'issued' IS NULL THEN
        RAISE EXCEPTION 'Thiếu bản Word hoặc sai lượt Pháp chế.' USING ERRCODE = '23514';
    END IF;
    FOREACH cap IN ARRAY ARRAY[NEW.ban_phap_che->'issued', NEW.ban_phap_che->'draft'] LOOP
        IF cap IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM hop_dong.tep_hop_dong w
            JOIN hop_dong.tep_hop_dong p ON p.hop_dong_id=w.hop_dong_id AND p.company_id=w.company_id
            WHERE w.hop_dong_id=NEW.hop_dong_id AND w.company_id=NEW.company_id
              AND w.id=(cap->>'sourceId')::integer AND p.id=(cap->>'pdfId')::integer
              AND w.loai_tep IN ('NGUON','LAM_VIEC') AND p.loai_tep='PDF_TRINH'
              AND w.loai_mime='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              AND p.loai_mime='application/pdf'
        ) THEN
            RAISE EXCEPTION 'Tệp Pháp chế không thuộc hồ sơ.' USING ERRCODE = '23514';
        END IF;
    END LOOP;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER hd_kiem_tra_ban_phap_che
    BEFORE INSERT OR UPDATE OF ban_phap_che, company_id, hop_dong_id, buoc, vai_tro, pham_vi_tham_dinh_lai
    ON hop_dong.luot_xu_ly_hop_dong FOR EACH ROW
    WHEN (NEW.ban_phap_che IS NOT NULL) EXECUTE FUNCTION hop_dong.kiem_tra_ban_phap_che();

-- Khi đang soạn chỉ chủ lượt được neo lên PDF nháp. Sau khi bàn giao,
-- Kế toán và người lập dùng bản của đúng đợt, kể cả khi trình lại cùng phiên bản.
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
                JOIN hop_dong.luot_xu_ly_hop_dong t ON t.id = NEW.luot_xu_ly_id
                    AND t.company_id = l.company_id AND t.hop_dong_id = l.hop_dong_id
                    AND t.phien_ban_id = l.phien_ban_id AND t.dot_xu_ly = l.dot_xu_ly
                WHERE l.phien_ban_id = p.id AND l.hop_dong_id = p.hop_dong_id AND l.company_id = p.company_id
                  AND l.vai_tro = 'PHAP_CHE'
                  AND (l.buoc = 'THAM_DINH_PHAP_CHE' OR
                       (l.buoc = 'THAM_DINH_LAI' AND l.pham_vi_tham_dinh_lai IN ('PHAP_CHE', 'CA_HAI')))
                  AND (
                      (l.trang_thai = 'DA_XU_LY' AND (
                          l.quyet_dinh = 'DONG_Y' OR
                          (l.buoc = 'THAM_DINH_PHAP_CHE' AND l.quyet_dinh = 'TRA_BO_SUNG') OR
                          (l.buoc = 'THAM_DINH_LAI' AND l.quyet_dinh = 'YEU_CAU_SUA')
                      ))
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
