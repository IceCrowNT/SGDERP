BEGIN;

-- CreateEnum
CREATE TYPE "cong_viec"."LoaiMucKeHoach" AS ENUM ('NHOM', 'CONG_VIEC');

-- CreateEnum
CREATE TYPE "cong_viec"."TrangThaiMucKeHoach" AS ENUM ('CHUA_THUC_HIEN', 'DANG_THUC_HIEN', 'HOAN_THANH');

-- CreateEnum
CREATE TYPE "cong_viec"."TrangThaiKeHoachNam" AS ENUM ('NHAP', 'CHO_DUYET', 'CO_HIEU_LUC');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "cong_viec"."LoaiThongBaoCongViec" ADD VALUE 'KE_HOACH_TRINH_DUYET';
ALTER TYPE "cong_viec"."LoaiThongBaoCongViec" ADD VALUE 'KE_HOACH_TRA_LAI';
ALTER TYPE "cong_viec"."LoaiThongBaoCongViec" ADD VALUE 'KE_HOACH_DA_DUYET';
ALTER TYPE "cong_viec"."LoaiThongBaoCongViec" ADD VALUE 'KE_HOACH_GIAO_VIEC';
ALTER TYPE "cong_viec"."LoaiThongBaoCongViec" ADD VALUE 'KE_HOACH_CHO_PHAN_CONG';
ALTER TYPE "cong_viec"."LoaiThongBaoCongViec" ADD VALUE 'KE_HOACH_HOAN_THANH';
ALTER TYPE "cong_viec"."LoaiThongBaoCongViec" ADD VALUE 'KE_HOACH_MO_LAI';

-- AlterTable
ALTER TABLE "cong_viec"."thong_bao_cong_viec" ADD COLUMN     "ke_hoach_nam_id" INTEGER,
ADD COLUMN     "lich_su_ke_hoach_id" INTEGER,
ADD COLUMN     "muc_ke_hoach_id" INTEGER;

-- CreateTable
CREATE TABLE "cong_viec"."ke_hoach_nam" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "department_id" INTEGER NOT NULL,
    "nam" INTEGER NOT NULL,
    "tieu_de" VARCHAR(255) NOT NULL,
    "trang_thai" "cong_viec"."TrangThaiKeHoachNam" NOT NULL DEFAULT 'NHAP',
    "nguoi_trinh_id" INTEGER,
    "trinh_luc" TIMESTAMPTZ(3),
    "nguoi_duyet_id" INTEGER,
    "duyet_luc" TIMESTAMPTZ(3),
    "ly_do_tra_lai" TEXT,
    "tai_lieu_nguon_id" INTEGER,
    "nguon" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "ma_yeu_cau" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ke_hoach_nam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cong_viec"."muc_ke_hoach" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "ke_hoach_id" INTEGER NOT NULL,
    "parent_id" INTEGER,
    "loai" "cong_viec"."LoaiMucKeHoach" NOT NULL,
    "la_viec_trien_khai" BOOLEAN NOT NULL DEFAULT false,
    "thu_tu" INTEGER NOT NULL DEFAULT 0,
    "tieu_de" VARCHAR(255) NOT NULL,
    "noi_dung" TEXT,
    "ket_qua_can_dat" TEXT,
    "giai_phap" TEXT,
    "dieu_kien" TEXT,
    "thoi_gian_nguon" TEXT,
    "han_hoan_thanh" DATE,
    "nguoi_thuc_hien_id" INTEGER,
    "trang_thai" "cong_viec"."TrangThaiMucKeHoach",
    "ket_qua_thuc_te" TEXT,
    "vuong_mac" TEXT,
    "cap_nhat_ket_qua_luc" TIMESTAMPTZ(3),
    "tai_khoan_cap_nhat_id" INTEGER,
    "hoan_thanh_luc" TIMESTAMPTZ(3),
    "diem_nguon" DECIMAL(12,2),
    "diem_phan_bo" DECIMAL(12,2),
    "nguon" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "ma_yeu_cau" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "muc_ke_hoach_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ke_hoach_nam_company_id_nam_idx" ON "cong_viec"."ke_hoach_nam"("company_id", "nam");

-- CreateIndex
CREATE UNIQUE INDEX "ke_hoach_nam_company_id_department_id_nam_key" ON "cong_viec"."ke_hoach_nam"("company_id", "department_id", "nam");

-- CreateIndex
CREATE UNIQUE INDEX "ke_hoach_nam_id_company_id_key" ON "cong_viec"."ke_hoach_nam"("id", "company_id");

-- CreateIndex
CREATE UNIQUE INDEX "ke_hoach_nam_company_id_ma_yeu_cau_key" ON "cong_viec"."ke_hoach_nam"("company_id", "ma_yeu_cau");

-- CreateIndex
CREATE INDEX "kh_tree_idx" ON "cong_viec"."muc_ke_hoach"("ke_hoach_id", "parent_id", "thu_tu", "id");

-- CreateIndex
CREATE INDEX "kh_assigned_idx" ON "cong_viec"."muc_ke_hoach"("company_id", "nguoi_thuc_hien_id", "trang_thai", "han_hoan_thanh");

-- CreateIndex
CREATE UNIQUE INDEX "muc_ke_hoach_id_company_id_key" ON "cong_viec"."muc_ke_hoach"("id", "company_id");

-- CreateIndex
CREATE UNIQUE INDEX "muc_ke_hoach_id_ke_hoach_id_company_id_key" ON "cong_viec"."muc_ke_hoach"("id", "ke_hoach_id", "company_id");

-- CreateIndex
CREATE UNIQUE INDEX "muc_ke_hoach_company_id_ma_yeu_cau_key" ON "cong_viec"."muc_ke_hoach"("company_id", "ma_yeu_cau");

-- CreateIndex
CREATE UNIQUE INDEX "kh_audit_company_key" ON "he_thong"."nhat_ky_hoat_dong"("id", "company_id");

-- CreateIndex
CREATE INDEX "kh_notification_plan_idx" ON "cong_viec"."thong_bao_cong_viec"("ke_hoach_nam_id", "company_id");

-- CreateIndex
CREATE INDEX "kh_notification_item_idx" ON "cong_viec"."thong_bao_cong_viec"("muc_ke_hoach_id", "company_id");

-- CreateIndex
CREATE UNIQUE INDEX "kh_notification_key" ON "cong_viec"."thong_bao_cong_viec"("lich_su_ke_hoach_id", "tai_khoan_nhan_id");

-- AddForeignKey
ALTER TABLE "cong_viec"."ke_hoach_nam" ADD CONSTRAINT "ke_hoach_nam_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cong_viec"."ke_hoach_nam" ADD CONSTRAINT "ke_hoach_nam_department_id_company_id_fkey" FOREIGN KEY ("department_id", "company_id") REFERENCES "chung"."phong_ban"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cong_viec"."ke_hoach_nam" ADD CONSTRAINT "ke_hoach_nam_tai_lieu_nguon_id_company_id_fkey" FOREIGN KEY ("tai_lieu_nguon_id", "company_id") REFERENCES "chung"."tai_lieu"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cong_viec"."ke_hoach_nam" ADD CONSTRAINT "ke_hoach_nam_nguoi_trinh_id_company_id_fkey" FOREIGN KEY ("nguoi_trinh_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cong_viec"."ke_hoach_nam" ADD CONSTRAINT "ke_hoach_nam_nguoi_duyet_id_company_id_fkey" FOREIGN KEY ("nguoi_duyet_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cong_viec"."muc_ke_hoach" ADD CONSTRAINT "muc_ke_hoach_ke_hoach_id_company_id_fkey" FOREIGN KEY ("ke_hoach_id", "company_id") REFERENCES "cong_viec"."ke_hoach_nam"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cong_viec"."muc_ke_hoach" ADD CONSTRAINT "muc_ke_hoach_parent_id_ke_hoach_id_company_id_fkey" FOREIGN KEY ("parent_id", "ke_hoach_id", "company_id") REFERENCES "cong_viec"."muc_ke_hoach"("id", "ke_hoach_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cong_viec"."muc_ke_hoach" ADD CONSTRAINT "muc_ke_hoach_nguoi_thuc_hien_id_company_id_fkey" FOREIGN KEY ("nguoi_thuc_hien_id", "company_id") REFERENCES "chung"."nhan_su"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cong_viec"."muc_ke_hoach" ADD CONSTRAINT "muc_ke_hoach_tai_khoan_cap_nhat_id_company_id_fkey" FOREIGN KEY ("tai_khoan_cap_nhat_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cong_viec"."thong_bao_cong_viec" ADD CONSTRAINT "thong_bao_cong_viec_ke_hoach_nam_id_company_id_fkey" FOREIGN KEY ("ke_hoach_nam_id", "company_id") REFERENCES "cong_viec"."ke_hoach_nam"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cong_viec"."thong_bao_cong_viec" ADD CONSTRAINT "thong_bao_cong_viec_muc_ke_hoach_id_company_id_fkey" FOREIGN KEY ("muc_ke_hoach_id", "company_id") REFERENCES "cong_viec"."muc_ke_hoach"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cong_viec"."thong_bao_cong_viec" ADD CONSTRAINT "thong_bao_cong_viec_lich_su_ke_hoach_id_company_id_fkey" FOREIGN KEY ("lich_su_ke_hoach_id", "company_id") REFERENCES "he_thong"."nhat_ky_hoat_dong"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE cong_viec.ke_hoach_nam
  ADD CONSTRAINT kh_header_fields CHECK (version > 0 AND nam BETWEEN 1 AND 9999 AND length(btrim(tieu_de)) > 0),
  ADD CONSTRAINT kh_approval_fields CHECK (
    (nguoi_trinh_id IS NULL) = (trinh_luc IS NULL)
    AND (nguoi_duyet_id IS NULL) = (duyet_luc IS NULL)
    AND (nguoi_trinh_id IS DISTINCT FROM nguoi_duyet_id OR nguoi_duyet_id IS NULL)
    AND CASE trang_thai
      WHEN 'NHAP' THEN (nguoi_trinh_id IS NULL AND nguoi_duyet_id IS NULL AND ly_do_tra_lai IS NULL)
        OR (nguoi_trinh_id IS NOT NULL AND nguoi_duyet_id IS NOT NULL AND coalesce(length(btrim(ly_do_tra_lai)),0) > 0)
      WHEN 'CHO_DUYET' THEN nguoi_trinh_id IS NOT NULL AND nguoi_duyet_id IS NULL AND ly_do_tra_lai IS NULL
      WHEN 'CO_HIEU_LUC' THEN nguoi_trinh_id IS NOT NULL AND nguoi_duyet_id IS NOT NULL AND ly_do_tra_lai IS NULL
    END
  );

CREATE FUNCTION cong_viec.kiem_tra_duyet_ke_hoach() RETURNS trigger LANGUAGE plpgsql AS $$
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
    IF (NEW.nguoi_trinh_id, NEW.trinh_luc) IS DISTINCT FROM (OLD.nguoi_trinh_id, OLD.trinh_luc)
       OR EXISTS (SELECT 1 FROM chung.tai_khoan s JOIN chung.tai_khoan d ON s.employee_id = d.employee_id
                  WHERE s.id = OLD.nguoi_trinh_id AND d.id = NEW.nguoi_duyet_id) THEN
      RAISE EXCEPTION 'Người xét duyệt phải khác người đã trình kế hoạch.';
    END IF;
  ELSIF OLD.trang_thai <> 'NHAP' OR NEW.trang_thai <> 'CHO_DUYET' THEN
    RAISE EXCEPTION 'Chuyển trạng thái kế hoạch không hợp lệ.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER kh_duyet BEFORE INSERT OR UPDATE OR DELETE ON cong_viec.ke_hoach_nam
  FOR EACH ROW EXECUTE FUNCTION cong_viec.kiem_tra_duyet_ke_hoach();

ALTER TABLE cong_viec.muc_ke_hoach
  ADD CONSTRAINT kh_item_fields CHECK (version > 0 AND length(btrim(tieu_de)) > 0 AND diem_phan_bo >= 0),
  ADD CONSTRAINT kh_item_completed CHECK (
    (trang_thai IS NOT DISTINCT FROM 'HOAN_THANH') = (hoan_thanh_luc IS NOT NULL)
    AND (hoan_thanh_luc IS NULL OR coalesce(length(btrim(ket_qua_thuc_te)), 0) > 0)
  ),
  ADD CONSTRAINT kh_group_fields CHECK (
    loai <> 'NHOM' OR (nguoi_thuc_hien_id IS NULL AND trang_thai IS NULL AND ket_qua_thuc_te IS NULL
    AND vuong_mac IS NULL AND cap_nhat_ket_qua_luc IS NULL AND tai_khoan_cap_nhat_id IS NULL
    AND NOT la_viec_trien_khai)
  );

CREATE FUNCTION cong_viec.kiem_tra_muc_ke_hoach() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  state cong_viec."TrangThaiKeHoachNam";
  parent cong_viec.muc_ke_hoach%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Chỉ cho phép gỡ mềm mục kế hoạch.'; END IF;
  SELECT trang_thai INTO STRICT state FROM cong_viec.ke_hoach_nam
    WHERE id = NEW.ke_hoach_id AND company_id = NEW.company_id FOR UPDATE;
  IF state = 'CHO_DUYET' THEN RAISE EXCEPTION 'Kế hoạch đang chờ duyệt.'; END IF;
  IF TG_OP = 'UPDATE' AND (NEW.company_id, NEW.ke_hoach_id, NEW.loai, NEW.la_viec_trien_khai, NEW.ma_yeu_cau)
        IS DISTINCT FROM (OLD.company_id, OLD.ke_hoach_id, OLD.loai, OLD.la_viec_trien_khai, OLD.ma_yeu_cau) THEN
    RAISE EXCEPTION 'Không đổi loại hoặc kế hoạch sở hữu mục.';
  END IF;
  IF state = 'NHAP' AND (NEW.la_viec_trien_khai OR NEW.trang_thai IS NOT NULL
      OR NEW.ket_qua_thuc_te IS NOT NULL OR NEW.vuong_mac IS NOT NULL OR NEW.cap_nhat_ket_qua_luc IS NOT NULL) THEN
    RAISE EXCEPTION 'Chỉ cập nhật thực hiện sau khi kế hoạch có hiệu lực.';
  END IF;
  IF state = 'CO_HIEU_LUC' AND NOT NEW.la_viec_trien_khai THEN
    IF TG_OP = 'INSERT' OR (NEW.parent_id,NEW.thu_tu,NEW.tieu_de,NEW.noi_dung,NEW.ket_qua_can_dat,NEW.giai_phap,
      NEW.dieu_kien,NEW.thoi_gian_nguon,NEW.han_hoan_thanh,NEW.diem_nguon,NEW.diem_phan_bo,NEW.nguon,NEW.deleted_at)
      IS DISTINCT FROM (OLD.parent_id,OLD.thu_tu,OLD.tieu_de,OLD.noi_dung,OLD.ket_qua_can_dat,OLD.giai_phap,
      OLD.dieu_kien,OLD.thoi_gian_nguon,OLD.han_hoan_thanh,OLD.diem_nguon,OLD.diem_phan_bo,OLD.nguon,OLD.deleted_at) THEN
      RAISE EXCEPTION 'Nội dung đã được duyệt phải được giữ nguyên.';
    END IF;
  END IF;
  IF NEW.parent_id IS NOT NULL THEN
    SELECT * INTO STRICT parent FROM cong_viec.muc_ke_hoach WHERE id = NEW.parent_id
      AND ke_hoach_id = NEW.ke_hoach_id AND company_id = NEW.company_id;
    IF (parent.loai = 'CONG_VIEC' AND NEW.loai = 'NHOM')
      OR (NEW.la_viec_trien_khai AND parent.loai <> 'CONG_VIEC')
      OR (NEW.deleted_at IS NULL AND parent.deleted_at IS NOT NULL)
      OR (NEW.deleted_at IS NULL AND NEW.trang_thai IS DISTINCT FROM 'HOAN_THANH' AND parent.trang_thai = 'HOAN_THANH') THEN
      RAISE EXCEPTION 'Không thể đặt mục dưới việc cha này.';
    END IF;
    IF (TG_OP = 'INSERT' OR NEW.parent_id IS DISTINCT FROM OLD.parent_id) AND EXISTS (
      WITH RECURSIVE ancestors(id,parent_id) AS (
        SELECT parent.id, parent.parent_id UNION ALL
        SELECT x.id,x.parent_id FROM cong_viec.muc_ke_hoach x JOIN ancestors a ON a.parent_id = x.id
      ) SELECT 1 FROM ancestors WHERE id = NEW.id
    ) THEN RAISE EXCEPTION 'Cây kế hoạch không được có chu trình.'; END IF;
  ELSIF NEW.la_viec_trien_khai THEN
    RAISE EXCEPTION 'Việc triển khai phải thuộc một đầu việc.';
  END IF;
  IF (NEW.deleted_at IS NOT NULL OR NEW.trang_thai = 'HOAN_THANH') AND EXISTS (
    SELECT 1 FROM cong_viec.muc_ke_hoach WHERE parent_id = NEW.id AND deleted_at IS NULL
      AND (NEW.deleted_at IS NOT NULL OR trang_thai IS DISTINCT FROM 'HOAN_THANH')
  ) THEN RAISE EXCEPTION 'Cần xử lý các việc con trước.'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER kh_cay BEFORE INSERT OR UPDATE OR DELETE ON cong_viec.muc_ke_hoach
  FOR EACH ROW EXECUTE FUNCTION cong_viec.kiem_tra_muc_ke_hoach();

CREATE UNIQUE INDEX kh_audit_operation_key ON he_thong.nhat_ky_hoat_dong
  (company_id, (du_lieu_moi->>'operationId')) WHERE phan_he = 'ANNUAL_PLAN';
CREATE FUNCTION he_thong.bao_ve_nhat_ky_ke_hoach() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Nhật ký kế hoạch chỉ cho phép ghi thêm.';
END $$;
CREATE TRIGGER kh_audit_update BEFORE UPDATE ON he_thong.nhat_ky_hoat_dong
  FOR EACH ROW WHEN (OLD.phan_he = 'ANNUAL_PLAN' OR NEW.phan_he = 'ANNUAL_PLAN')
  EXECUTE FUNCTION he_thong.bao_ve_nhat_ky_ke_hoach();
CREATE TRIGGER kh_audit_delete BEFORE DELETE ON he_thong.nhat_ky_hoat_dong
  FOR EACH ROW WHEN (OLD.phan_he = 'ANNUAL_PLAN') EXECUTE FUNCTION he_thong.bao_ve_nhat_ky_ke_hoach();

ALTER TABLE cong_viec.thong_bao_cong_viec DROP CONSTRAINT notification_event_source_check,
  ADD CONSTRAINT notification_event_source_check CHECK (
    num_nonnulls(cong_viec_id,ho_so_quy_trinh_id,muc_ke_hoach_id,ke_hoach_nam_id) = 1
    AND (cong_viec_id IS NOT NULL) = (version_su_kien IS NOT NULL)
    AND (ho_so_quy_trinh_id IS NOT NULL) = (lich_su_quy_trinh_id IS NOT NULL)
    AND ((muc_ke_hoach_id IS NOT NULL OR ke_hoach_nam_id IS NOT NULL) = (lich_su_ke_hoach_id IS NOT NULL))
    AND CASE
      WHEN muc_ke_hoach_id IS NOT NULL THEN loai::text IN ('KE_HOACH_GIAO_VIEC','KE_HOACH_CHO_PHAN_CONG','KE_HOACH_HOAN_THANH','KE_HOACH_MO_LAI')
      WHEN ke_hoach_nam_id IS NOT NULL THEN loai::text IN ('KE_HOACH_TRINH_DUYET','KE_HOACH_TRA_LAI','KE_HOACH_DA_DUYET')
      WHEN ho_so_quy_trinh_id IS NOT NULL THEN loai::text IN ('BUOC_QUY_TRINH','KET_QUA_QUY_TRINH','QUY_TRINH_TAM_DUNG')
      ELSE loai::text IN ('YEU_CAU_MOI','CAP_NHAT','CAN_NGHIEM_THU','CAN_BO_SUNG','HOAN_THANH','DA_HUY')
    END
  );
CREATE FUNCTION cong_viec.kiem_tra_thong_bao_ke_hoach() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.lich_su_ke_hoach_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM he_thong.nhat_ky_hoat_dong WHERE id = NEW.lich_su_ke_hoach_id
      AND company_id = NEW.company_id AND phan_he = 'ANNUAL_PLAN'
      AND doi_tuong_id = coalesce('item:' || NEW.muc_ke_hoach_id, 'plan:' || NEW.ke_hoach_nam_id)
      AND du_lieu_moi->>'loaiThongBao' = NEW.loai::text
  ) THEN RAISE EXCEPTION 'Thông báo kế hoạch không khớp sự kiện.'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER kh_notification_event BEFORE INSERT OR UPDATE OF loai, company_id, muc_ke_hoach_id,
    ke_hoach_nam_id, lich_su_ke_hoach_id ON cong_viec.thong_bao_cong_viec
  FOR EACH ROW EXECUTE FUNCTION cong_viec.kiem_tra_thong_bao_ke_hoach();

INSERT INTO phan_quyen.quyen (phan_he,hanh_dong,ten_quyen,pham_vi,updated_at)
VALUES ('ANNUAL_PLAN','VIEW','Xem việc kế hoạch được giao','ALL',CURRENT_TIMESTAMP),
       ('ANNUAL_PLAN','UPDATE','Chia việc và cập nhật kết quả','ALL',CURRENT_TIMESTAMP),
       ('ANNUAL_PLAN','MANAGE','Quản lý kế hoạch phòng phụ trách','ALL',CURRENT_TIMESTAMP),
       ('ANNUAL_PLAN','VIEW_ALL','Xem kế hoạch toàn công ty','ALL',CURRENT_TIMESTAMP),
       ('ANNUAL_PLAN','APPROVE','Duyệt hoặc trả lại kế hoạch phòng','ALL',CURRENT_TIMESTAMP)
ON CONFLICT (phan_he,hanh_dong) DO NOTHING;
COMMIT;
