-- AlterTable
ALTER TABLE "hop_dong"."luot_xu_ly_hop_dong" ADD COLUMN     "ban_phap_che" JSONB;

-- Các bản Word và PDF của lượt Pháp chế phải thuộc cùng hồ sơ và công ty.
CREATE FUNCTION hop_dong.kiem_tra_ban_phap_che() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    cap jsonb;
BEGIN
    IF NEW.buoc <> 'THAM_DINH_PHAP_CHE' OR NEW.vai_tro <> 'PHAP_CHE' OR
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

CREATE TRIGGER hd_kiem_tra_ban_phap_che
    BEFORE INSERT OR UPDATE OF ban_phap_che, company_id, hop_dong_id, buoc, vai_tro
    ON hop_dong.luot_xu_ly_hop_dong FOR EACH ROW
    WHEN (NEW.ban_phap_che IS NOT NULL) EXECUTE FUNCTION hop_dong.kiem_tra_ban_phap_che();

-- Giữ nguyên kiểm tra cũ và cho phép neo trên PDF mà Pháp chế đã bàn giao ở chính phiên bản này.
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
                  AND l.buoc = 'THAM_DINH_PHAP_CHE' AND l.trang_thai = 'DA_XU_LY'
                  AND l.quyet_dinh IN ('DONG_Y', 'TRA_BO_SUNG')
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
