BEGIN;
ALTER TABLE cong_viec.ke_hoach_nam
  DROP CONSTRAINT kh_approval_fields,
  ADD CONSTRAINT kh_approval_fields CHECK (
    (nguoi_trinh_id IS NULL) = (trinh_luc IS NULL)
    AND (nguoi_duyet_id IS NULL) = (duyet_luc IS NULL)
    AND CASE trang_thai
      WHEN 'NHAP' THEN (nguoi_trinh_id IS NULL AND nguoi_duyet_id IS NULL AND ly_do_tra_lai IS NULL)
        OR (nguoi_trinh_id IS NOT NULL AND nguoi_duyet_id IS NOT NULL AND coalesce(length(btrim(ly_do_tra_lai)),0) > 0)
      WHEN 'CHO_DUYET' THEN nguoi_trinh_id IS NOT NULL AND nguoi_duyet_id IS NULL AND ly_do_tra_lai IS NULL
      WHEN 'CO_HIEU_LUC' THEN nguoi_trinh_id IS NOT NULL AND nguoi_duyet_id IS NOT NULL AND ly_do_tra_lai IS NULL
    END
  );

CREATE OR REPLACE FUNCTION cong_viec.kiem_tra_duyet_ke_hoach() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Không xóa vật lý kế hoạch.'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.trang_thai <> 'NHAP' OR NEW.nguoi_trinh_id IS NOT NULL THEN
      RAISE EXCEPTION 'Kế hoạch mới phải ở trạng thái nháp.';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.company_id, NEW.department_id, NEW.nam, NEW.ma_yeu_cau)
      IS DISTINCT FROM (OLD.company_id, OLD.department_id, OLD.nam, OLD.ma_yeu_cau) THEN
    RAISE EXCEPTION 'Không đổi năm hoặc phòng sở hữu kế hoạch.';
  END IF;
  IF (OLD.trang_thai <> 'NHAP' OR NEW.trang_thai <> 'NHAP') AND
      (NEW.tieu_de, NEW.tai_lieu_nguon_id, NEW.nguon) IS DISTINCT FROM
      (OLD.tieu_de, OLD.tai_lieu_nguon_id, OLD.nguon) THEN
    RAISE EXCEPTION 'Chỉ được sửa nội dung kế hoạch khi đang soạn.';
  END IF;
  IF NEW.trang_thai = OLD.trang_thai THEN
    IF (NEW.nguoi_trinh_id, NEW.trinh_luc, NEW.nguoi_duyet_id, NEW.duyet_luc, NEW.ly_do_tra_lai) IS DISTINCT FROM
       (OLD.nguoi_trinh_id, OLD.trinh_luc, OLD.nguoi_duyet_id, OLD.duyet_luc, OLD.ly_do_tra_lai) THEN
      RAISE EXCEPTION 'Thông tin xét duyệt chỉ thay đổi khi chuyển trạng thái.';
    END IF;
  ELSIF OLD.trang_thai = 'CHO_DUYET' AND NEW.trang_thai IN ('NHAP','CO_HIEU_LUC') THEN
    IF (NEW.nguoi_trinh_id, NEW.trinh_luc) IS DISTINCT FROM (OLD.nguoi_trinh_id, OLD.trinh_luc) THEN
      RAISE EXCEPTION 'Phải giữ người trình và thời điểm trình khi xét duyệt.';
    END IF;
  ELSIF OLD.trang_thai <> 'NHAP' OR NEW.trang_thai <> 'CHO_DUYET' THEN
    RAISE EXCEPTION 'Chuyển trạng thái kế hoạch không hợp lệ.';
  END IF;
  RETURN NEW;
END $$;
ALTER TABLE cong_viec.cong_viec_ho_tro
  DROP CONSTRAINT cv_nghiem_thu,
  ADD CONSTRAINT cv_nghiem_thu CHECK (
    (che_do_nghiem_thu = 'KHONG_CAN') = (nguoi_nghiem_thu_id IS NULL)
    AND (NOT nghiem_thu_bat_buoc OR che_do_nghiem_thu <> 'KHONG_CAN')
    AND (che_do_nghiem_thu <> 'NGUOI_YEU_CAU' OR nguoi_nghiem_thu_id = nguoi_yeu_cau_id)
    AND (nguoi_thuc_hien_id IS NULL OR nguoi_nghiem_thu_id IS DISTINCT FROM nguoi_thuc_hien_id
         OR nguoi_nghiem_thu_id = nguoi_yeu_cau_id)
  );
COMMIT;
