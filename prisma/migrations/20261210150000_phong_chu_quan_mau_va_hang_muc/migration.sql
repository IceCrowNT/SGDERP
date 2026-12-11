BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE quy_trinh.mau_quy_trinh
  ADD COLUMN phong_chu_quan_id integer,
  ADD CONSTRAINT qt_mau_phong_chu_quan_fk
    FOREIGN KEY (phong_chu_quan_id, company_id) REFERENCES chung.phong_ban (id, company_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX qt_mau_phong_chu_quan_idx
  ON quy_trinh.mau_quy_trinh (company_id, phong_chu_quan_id, trang_thai);

ALTER TABLE cong_viec.muc_ke_hoach
  ADD COLUMN mau_quy_trinh_id integer,
  ADD CONSTRAINT kh_muc_mau_quy_trinh_fk
    FOREIGN KEY (mau_quy_trinh_id, company_id) REFERENCES quy_trinh.mau_quy_trinh (id, company_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX kh_muc_mau_quy_trinh_idx
  ON cong_viec.muc_ke_hoach (mau_quy_trinh_id, company_id);

CREATE FUNCTION cong_viec.kiem_tra_mau_cua_muc_ke_hoach() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  plan cong_viec.ke_hoach_nam%ROWTYPE;
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.mau_quy_trinh_id IS NULL)
     OR (TG_OP = 'UPDATE' AND NEW.mau_quy_trinh_id IS NOT DISTINCT FROM OLD.mau_quy_trinh_id) THEN
    RETURN NEW;
  END IF;

  SELECT * INTO STRICT plan FROM cong_viec.ke_hoach_nam
   WHERE id = NEW.ke_hoach_id AND company_id = NEW.company_id FOR UPDATE;
  IF plan.trang_thai <> 'NHAP' THEN
    RAISE EXCEPTION 'Chỉ có thể đổi mẫu quy trình khi kế hoạch còn là bản nháp.';
  END IF;

  IF NEW.mau_quy_trinh_id IS NOT NULL THEN
    PERFORM 1 FROM quy_trinh.mau_quy_trinh
     WHERE id = NEW.mau_quy_trinh_id AND company_id = NEW.company_id
       AND phong_chu_quan_id = plan.department_id AND trang_thai = 'PUBLISHED' FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Hãy chọn mẫu đã phát hành của phòng lập kế hoạch.';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER kh_mau_quy_trinh BEFORE INSERT OR UPDATE OF mau_quy_trinh_id ON cong_viec.muc_ke_hoach
  FOR EACH ROW EXECUTE FUNCTION cong_viec.kiem_tra_mau_cua_muc_ke_hoach();

COMMIT;
