BEGIN;
SET LOCAL lock_timeout = '10s';

-- Các hợp đồng đã có và phụ lục nằm trong Word không cần gán lại dữ liệu.
ALTER TABLE hop_dong.hop_dong
    ADD COLUMN parent_id integer,
    ADD CONSTRAINT hd_khong_tu_lien_ket CHECK (parent_id <> id),
    ADD CONSTRAINT hd_hop_dong_goc_fk FOREIGN KEY (parent_id, company_id)
        REFERENCES hop_dong.hop_dong (id, company_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX hd_phu_luc_trang_thai ON hop_dong.hop_dong (company_id, parent_id, trang_thai);

-- Gắn hợp đồng gốc khi tạo hồ sơ phụ lục. Liên kết cố định một cấp nên không thể tạo vòng.
CREATE FUNCTION hop_dong.kiem_tra_hop_dong_goc() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
            RAISE EXCEPTION 'Không thể đổi hợp đồng gốc của hồ sơ đã lập.' USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;
    IF NEW.parent_id IS NULL THEN RETURN NEW; END IF;

    -- Cho phép lập nhiều phụ lục cùng lúc, giữ nguyên trạng thái gốc trong giao dịch.
    PERFORM 1 FROM hop_dong.hop_dong
        WHERE id = NEW.parent_id AND company_id = NEW.company_id
          AND parent_id IS NULL AND trang_thai = 'HOAN_THANH'
        FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Phụ lục phải thuộc một hợp đồng gốc đã hoàn thành trong cùng công ty.'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER hd_kiem_tra_hop_dong_goc
    BEFORE INSERT OR UPDATE OF parent_id ON hop_dong.hop_dong
    FOR EACH ROW EXECUTE FUNCTION hop_dong.kiem_tra_hop_dong_goc();

COMMIT;
