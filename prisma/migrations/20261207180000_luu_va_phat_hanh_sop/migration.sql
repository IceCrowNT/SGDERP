BEGIN;

ALTER TABLE ke_toan.sop_ke_toan DROP CONSTRAINT sop_loai;
ALTER TABLE ke_toan.sop_ke_toan ADD CONSTRAINT sop_loai CHECK (
  loai_nghiep_vu IN ('CHUA_PHAN_LOAI','THANH_TOAN','TAM_UNG','HOAN_UNG','THU_HOI','CHI_BO_SUNG','NGHIEP_VU_KHAC')
);

CREATE OR REPLACE FUNCTION ke_toan.kiem_tra_sop() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (OLD.id, OLD.company_id, OLD.ma, OLD.phien_ban) IS DISTINCT FROM (NEW.id, NEW.company_id, NEW.ma, NEW.phien_ban)
      OR (OLD.trang_thai <> 'NHAP' AND (
        OLD.trang_thai <> 'DA_PHAT_HANH' OR NEW.trang_thai <> 'NGUNG_SU_DUNG'
        OR (to_jsonb(OLD) - 'trang_thai' - 'updated_at') <> (to_jsonb(NEW) - 'trang_thai' - 'updated_at')
      )) THEN RAISE EXCEPTION 'Phiên bản SOP đã khóa'; END IF;
  END IF;
  -- Chỉ định người xử lý có thể làm sau khi đưa mẫu vào danh mục.
  IF NEW.trang_thai = 'DA_PHAT_HANH' AND (
    NEW.loai_nghiep_vu = 'CHUA_PHAN_LOAI'
    OR (NEW.loai_nghiep_vu = 'TAM_UNG' AND NEW.sop_hoan_ung_id IS NULL)
    OR (NEW.loai_nghiep_vu = 'HOAN_UNG' AND (NEW.sop_thu_hoi_id IS NULL OR NEW.sop_chi_bo_sung_id IS NULL))
  ) THEN RAISE EXCEPTION 'SOP thiếu cấu hình phát hành'; END IF;
  IF EXISTS (
    SELECT 1 FROM (VALUES (NEW.sop_hoan_ung_id, 'HOAN_UNG'), (NEW.sop_thu_hoi_id, 'THU_HOI'), (NEW.sop_chi_bo_sung_id, 'CHI_BO_SUNG')) v(id, loai)
    WHERE v.id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM ke_toan.sop_ke_toan s WHERE s.id=v.id AND s.company_id=NEW.company_id AND s.loai_nghiep_vu=v.loai
      AND (s.trang_thai='DA_PHAT_HANH' OR (NEW.trang_thai <> 'DA_PHAT_HANH' AND s.trang_thai='NGUNG_SU_DUNG'))
    )
  ) THEN RAISE EXCEPTION 'SOP liên kết không phù hợp'; END IF;
  RETURN NEW;
END;
$$;

COMMIT;
