BEGIN;

ALTER TABLE quy_trinh.ho_so_quy_trinh
  ADD COLUMN du_lieu_khoi_tao JSONB,
  ADD CONSTRAINT ho_so_quy_trinh_du_lieu_khoi_tao_object
    CHECK (jsonb_typeof(du_lieu_khoi_tao) = 'object');

ALTER TABLE quy_trinh.buoc_xu_ly_quy_trinh
  ADD COLUMN du_lieu_nhap JSONB,
  ADD CONSTRAINT buoc_xu_ly_quy_trinh_du_lieu_nhap_object
    CHECK (jsonb_typeof(du_lieu_nhap) = 'object');

CREATE OR REPLACE FUNCTION public.bao_ve_ho_so_quy_trinh() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, chung, phan_quyen, he_thong, ai, cong_viec, quy_trinh, tai_san, vat_tu, khong_gian_3d, public, pg_temp AS $$
BEGIN
  IF NEW.ma <> OLD.ma OR NEW.company_id <> OLD.company_id OR NEW.nguoi_gui_id <> OLD.nguoi_gui_id
     OR NEW.tai_khoan_tao_id <> OLD.tai_khoan_tao_id OR NEW.ho_so_truoc_id IS DISTINCT FROM OLD.ho_so_truoc_id THEN
    RAISE EXCEPTION 'Định danh hồ sơ bất biến';
  END IF;
  IF OLD.trang_thai <> 'DRAFT' AND (
    NEW.tieu_de <> OLD.tieu_de OR NEW.noi_dung <> OLD.noi_dung
    OR NEW.du_lieu_khoi_tao IS DISTINCT FROM OLD.du_lieu_khoi_tao
    OR NEW.mau_quy_trinh_id <> OLD.mau_quy_trinh_id OR NEW.phong_nguoi_gui_id <> OLD.phong_nguoi_gui_id
    OR NEW.thoi_diem_gui IS DISTINCT FROM OLD.thoi_diem_gui
  ) THEN
    RAISE EXCEPTION 'Nội dung hồ sơ đã gửi bất biến';
  END IF;
  IF OLD.trang_thai IN ('COMPLETED','REJECTED','CANCELLED') AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'Hồ sơ đã kết thúc';
  END IF;
  RETURN NEW;
END $$;

COMMIT;
