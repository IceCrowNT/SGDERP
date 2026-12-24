BEGIN;

-- Hồ sơ và hạng mục kế hoạch vẫn giữ khóa ngoại RESTRICT tới phiên bản.
-- Chỉ các bước cấu thành phiên bản được xóa cùng mẫu.
ALTER TABLE quy_trinh.buoc_mau_quy_trinh
  DROP CONSTRAINT buoc_mau_quy_trinh_dinh_danh_mau_dinh_danh_cong_ty_fkey,
  ADD CONSTRAINT buoc_mau_quy_trinh_dinh_danh_mau_dinh_danh_cong_ty_fkey
    FOREIGN KEY (mau_quy_trinh_id, company_id)
    REFERENCES quy_trinh.mau_quy_trinh(id, company_id) ON DELETE CASCADE ON UPDATE CASCADE;

CREATE OR REPLACE TRIGGER mau_quy_trinh_bat_bien
  BEFORE UPDATE ON quy_trinh.mau_quy_trinh
  FOR EACH ROW EXECUTE FUNCTION public.bao_ve_mau_quy_trinh();

CREATE OR REPLACE FUNCTION public.bao_ve_buoc_mau_quy_trinh() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, quy_trinh, pg_temp AS $$
DECLARE
  la_nhap boolean;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    SELECT trang_thai = 'DRAFT' INTO la_nhap FROM quy_trinh.mau_quy_trinh
      WHERE id = OLD.mau_quy_trinh_id AND company_id = OLD.company_id FOR UPDATE;
    -- Khi FK xóa theo mẫu, hàng cha đã biến mất. Xóa trực tiếp vẫn phải là bản nháp.
    IF TG_OP = 'DELETE' AND NOT FOUND THEN RETURN OLD; END IF;
    IF la_nhap IS NOT TRUE THEN RAISE EXCEPTION 'Bước mẫu đã phát hành bất biến'; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  PERFORM 1 FROM quy_trinh.mau_quy_trinh
    WHERE id = NEW.mau_quy_trinh_id AND company_id = NEW.company_id AND trang_thai = 'DRAFT' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bước mẫu đã phát hành bất biến'; END IF;
  RETURN NEW;
END $$;

COMMIT;
