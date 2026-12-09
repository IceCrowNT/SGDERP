BEGIN;
SET LOCAL lock_timeout = '10s';

-- AlterEnum
ALTER TYPE "cong_viec"."LoaiThongBaoCongViec" ADD VALUE 'DE_NGHI_THANH_TOAN';

-- Mã cấp tại DB dùng chung cho các giao dịch tạo hồ sơ đồng thời.
CREATE SEQUENCE ke_toan.ma_dntt_seq AS bigint;

-- AlterTable
ALTER TABLE "cong_viec"."thong_bao_cong_viec" ADD COLUMN     "de_nghi_ke_toan_id" INTEGER;

-- CreateTable
CREATE TABLE "ke_toan"."de_nghi_ke_toan" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "sop_id" INTEGER NOT NULL,
    "tai_khoan_lap_id" INTEGER NOT NULL,
    "department_id" INTEGER,
    "ma_yeu_cau" UUID NOT NULL,
    "ma" VARCHAR(40) NOT NULL DEFAULT ('DNTT-'::text || (nextval('ke_toan.ma_dntt_seq'::regclass))::text),
    "ten_cong_ty" VARCHAR(255) NOT NULL,
    "ten_nguoi_lap" VARCHAR(255) NOT NULL,
    "ten_phong_ban" VARCHAR(255),
    "ngay_de_nghi" DATE NOT NULL,
    "du_an" VARCHAR(255),
    "han_thanh_toan" DATE,
    "noi_dung" TEXT NOT NULL DEFAULT '',
    "ten_ben_thu_huong" VARCHAR(255),
    "phuong_thuc_de_nghi" VARCHAR(20),
    "so_tk_thu_huong" VARCHAR(100),
    "ngan_hang_thu_huong" VARCHAR(255),
    "trang_thai" VARCHAR(20) NOT NULL DEFAULT 'NHAP',
    "phien_ban_ghi" INTEGER NOT NULL DEFAULT 1,
    "lan_trinh" INTEGER NOT NULL DEFAULT 0,
    "gui_luc" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "de_nghi_ke_toan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ke_toan"."dong_chi_phi_de_nghi" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "de_nghi_id" INTEGER NOT NULL,
    "thu_tu" INTEGER NOT NULL,
    "noi_dung" TEXT NOT NULL,
    "so_chung_tu" VARCHAR(150),
    "ngay_chung_tu" DATE,
    "so_tien_ke_khai" DECIMAL(18,0) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "dong_chi_phi_de_nghi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ke_toan"."tep_de_nghi_ke_toan" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "de_nghi_id" INTEGER NOT NULL,
    "tai_khoan_tao_id" INTEGER NOT NULL,
    "ma_yeu_cau" UUID NOT NULL,
    "khoa_luu_tru" UUID NOT NULL,
    "ten_tep_goc" VARCHAR(255) NOT NULL,
    "loai_mime" VARCHAR(120) NOT NULL,
    "kich_thuoc" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tep_de_nghi_ke_toan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "dntt_ho_so_ca_nhan" ON "ke_toan"."de_nghi_ke_toan"("company_id", "tai_khoan_lap_id", "updated_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "de_nghi_ke_toan_id_company_id_key" ON "ke_toan"."de_nghi_ke_toan"("id", "company_id");

-- CreateIndex
CREATE UNIQUE INDEX "de_nghi_ke_toan_company_id_ma_key" ON "ke_toan"."de_nghi_ke_toan"("company_id", "ma");

-- CreateIndex
CREATE UNIQUE INDEX "dntt_tao_mot_lan" ON "ke_toan"."de_nghi_ke_toan"("company_id", "tai_khoan_lap_id", "ma_yeu_cau");

-- CreateIndex
CREATE UNIQUE INDEX "dong_chi_phi_de_nghi_de_nghi_id_thu_tu_key" ON "ke_toan"."dong_chi_phi_de_nghi"("de_nghi_id", "thu_tu");

-- CreateIndex
CREATE UNIQUE INDEX "tep_de_nghi_ke_toan_khoa_luu_tru_key" ON "ke_toan"."tep_de_nghi_ke_toan"("khoa_luu_tru");

-- CreateIndex
CREATE UNIQUE INDEX "tep_de_nghi_ke_toan_de_nghi_id_ma_yeu_cau_key" ON "ke_toan"."tep_de_nghi_ke_toan"("de_nghi_id", "ma_yeu_cau");

-- CreateIndex
CREATE UNIQUE INDEX "dntt_thong_bao_nguoi_nhan" ON "cong_viec"."thong_bao_cong_viec"("de_nghi_ke_toan_id", "tai_khoan_nhan_id");

-- AddForeignKey
ALTER TABLE "ke_toan"."de_nghi_ke_toan" ADD CONSTRAINT "de_nghi_ke_toan_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ke_toan"."de_nghi_ke_toan" ADD CONSTRAINT "de_nghi_ke_toan_sop_id_company_id_fkey" FOREIGN KEY ("sop_id", "company_id") REFERENCES "ke_toan"."sop_ke_toan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ke_toan"."de_nghi_ke_toan" ADD CONSTRAINT "de_nghi_ke_toan_tai_khoan_lap_id_company_id_fkey" FOREIGN KEY ("tai_khoan_lap_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ke_toan"."de_nghi_ke_toan" ADD CONSTRAINT "de_nghi_ke_toan_department_id_company_id_fkey" FOREIGN KEY ("department_id", "company_id") REFERENCES "chung"."phong_ban"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ke_toan"."dong_chi_phi_de_nghi" ADD CONSTRAINT "dong_chi_phi_de_nghi_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ke_toan"."dong_chi_phi_de_nghi" ADD CONSTRAINT "dong_chi_phi_de_nghi_de_nghi_id_company_id_fkey" FOREIGN KEY ("de_nghi_id", "company_id") REFERENCES "ke_toan"."de_nghi_ke_toan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ke_toan"."tep_de_nghi_ke_toan" ADD CONSTRAINT "tep_de_nghi_ke_toan_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ke_toan"."tep_de_nghi_ke_toan" ADD CONSTRAINT "tep_de_nghi_ke_toan_de_nghi_id_company_id_fkey" FOREIGN KEY ("de_nghi_id", "company_id") REFERENCES "ke_toan"."de_nghi_ke_toan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ke_toan"."tep_de_nghi_ke_toan" ADD CONSTRAINT "tep_de_nghi_ke_toan_tai_khoan_tao_id_company_id_fkey" FOREIGN KEY ("tai_khoan_tao_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cong_viec"."thong_bao_cong_viec" ADD CONSTRAINT "dntt_thong_bao_fk" FOREIGN KEY ("de_nghi_ke_toan_id", "company_id") REFERENCES "ke_toan"."de_nghi_ke_toan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE ke_toan.de_nghi_ke_toan
  ADD CONSTRAINT dntt_phien_ban CHECK (phien_ban_ghi > 0),
  ADD CONSTRAINT dntt_phuong_thuc CHECK (phuong_thuc_de_nghi IN ('TIEN_MAT', 'CHUYEN_KHOAN')),
  ADD CONSTRAINT dntt_trang_thai CHECK (
    (trang_thai = 'NHAP' AND lan_trinh = 0 AND gui_luc IS NULL)
    OR (trang_thai = 'CHO_KIEM_TRA' AND lan_trinh > 0 AND gui_luc IS NOT NULL)
  );

ALTER TABLE ke_toan.dong_chi_phi_de_nghi
  ADD CONSTRAINT dntt_dong_thu_tu CHECK (thu_tu > 0),
  ADD CONSTRAINT dntt_dong_so_tien CHECK (so_tien_ke_khai >= 0);

ALTER TABLE ke_toan.tep_de_nghi_ke_toan
  ADD CONSTRAINT dntt_tep_kich_thuoc CHECK (kich_thuoc > 0),
  ADD CONSTRAINT dntt_tep_sha256 CHECK (sha256 ~ '^[0-9a-f]{64}$');

-- Hồ sơ giữ ID phiên bản gốc kể cả khi mẫu mới đã được phát hành.
CREATE FUNCTION ke_toan.kiem_tra_sop_de_nghi() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (OLD.sop_id, OLD.company_id) = (NEW.sop_id, NEW.company_id) THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM ke_toan.sop_ke_toan
    WHERE id = NEW.sop_id AND company_id = NEW.company_id
      AND loai_nghiep_vu = 'THANH_TOAN' AND trang_thai = 'DA_PHAT_HANH'
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Chọn phiên bản SOP thanh toán đang phát hành của công ty.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER dntt_sop_hien_hanh BEFORE INSERT OR UPDATE OF sop_id, company_id
  ON ke_toan.de_nghi_ke_toan FOR EACH ROW EXECUTE FUNCTION ke_toan.kiem_tra_sop_de_nghi();

INSERT INTO phan_quyen.quyen (phan_he, hanh_dong, ten_quyen, pham_vi, updated_at)
VALUES ('ACCOUNTING_REQUEST', 'VIEW', 'Tiếp nhận đề nghị thanh toán', 'ALL', CURRENT_TIMESTAMP)
ON CONFLICT (phan_he, hanh_dong) DO NOTHING;

ALTER TABLE cong_viec.thong_bao_cong_viec DROP CONSTRAINT notification_event_source_check,
  ADD CONSTRAINT notification_event_source_check CHECK (
    num_nonnulls(cong_viec_id,ho_so_quy_trinh_id,muc_ke_hoach_id,ke_hoach_nam_id,de_nghi_ke_toan_id) = 1
    AND (cong_viec_id IS NOT NULL) = (version_su_kien IS NOT NULL)
    AND (ho_so_quy_trinh_id IS NOT NULL) = (lich_su_quy_trinh_id IS NOT NULL)
    AND ((muc_ke_hoach_id IS NOT NULL OR ke_hoach_nam_id IS NOT NULL) = (lich_su_ke_hoach_id IS NOT NULL))
    AND CASE
      WHEN de_nghi_ke_toan_id IS NOT NULL THEN loai::text = 'DE_NGHI_THANH_TOAN'
      WHEN muc_ke_hoach_id IS NOT NULL THEN loai::text IN ('KE_HOACH_GIAO_VIEC','KE_HOACH_CHO_PHAN_CONG','KE_HOACH_HOAN_THANH','KE_HOACH_MO_LAI')
      WHEN ke_hoach_nam_id IS NOT NULL THEN loai::text IN ('KE_HOACH_TRINH_DUYET','KE_HOACH_TRA_LAI','KE_HOACH_DA_DUYET')
      WHEN ho_so_quy_trinh_id IS NOT NULL THEN loai::text IN ('BUOC_QUY_TRINH','KET_QUA_QUY_TRINH','QUY_TRINH_TAM_DUNG')
      ELSE loai::text IN ('YEU_CAU_MOI','CAP_NHAT','CAN_NGHIEM_THU','CAN_BO_SUNG','HOAN_THANH','DA_HUY')
    END
  );

COMMIT;
