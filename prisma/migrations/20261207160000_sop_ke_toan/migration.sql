BEGIN;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "ke_toan";

-- CreateTable
CREATE TABLE "ke_toan"."sop_ke_toan" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "ma" VARCHAR(60) NOT NULL,
    "ten" VARCHAR(255) NOT NULL,
    "nhom" VARCHAR(150) NOT NULL DEFAULT '',
    "phien_ban" INTEGER NOT NULL DEFAULT 1,
    "trang_thai" VARCHAR(20) NOT NULL DEFAULT 'NHAP',
    "loai_nghiep_vu" VARCHAR(24) NOT NULL DEFAULT 'CHUA_PHAN_LOAI',
    "chung_tu_can_nop" JSONB NOT NULL DEFAULT '[]',
    "kiem_tra" TEXT NOT NULL DEFAULT '',
    "luu_y" TEXT NOT NULL DEFAULT '',
    "tham_chieu_nguon" JSONB NOT NULL DEFAULT '{}',
    "cac_buoc_xu_ly" JSONB NOT NULL DEFAULT '[]',
    "cho_phep_hoan_tung_phan" BOOLEAN NOT NULL DEFAULT false,
    "sop_hoan_ung_id" INTEGER,
    "sop_thu_hoi_id" INTEGER,
    "sop_chi_bo_sung_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sop_ke_toan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sop_ke_toan_id_company_id_key" ON "ke_toan"."sop_ke_toan"("id", "company_id");

-- CreateIndex
CREATE UNIQUE INDEX "sop_ke_toan_company_id_ma_phien_ban_key" ON "ke_toan"."sop_ke_toan"("company_id", "ma", "phien_ban");

-- AddForeignKey
ALTER TABLE "ke_toan"."sop_ke_toan" ADD CONSTRAINT "sop_ke_toan_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ke_toan"."sop_ke_toan" ADD CONSTRAINT "sop_ke_toan_sop_hoan_ung_id_company_id_fkey" FOREIGN KEY ("sop_hoan_ung_id", "company_id") REFERENCES "ke_toan"."sop_ke_toan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ke_toan"."sop_ke_toan" ADD CONSTRAINT "sop_ke_toan_sop_thu_hoi_id_company_id_fkey" FOREIGN KEY ("sop_thu_hoi_id", "company_id") REFERENCES "ke_toan"."sop_ke_toan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ke_toan"."sop_ke_toan" ADD CONSTRAINT "sop_ke_toan_sop_chi_bo_sung_id_company_id_fkey" FOREIGN KEY ("sop_chi_bo_sung_id", "company_id") REFERENCES "ke_toan"."sop_ke_toan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE ke_toan.sop_ke_toan
  ADD CONSTRAINT sop_ma_ten CHECK (btrim(ma) <> '' AND ma = upper(btrim(ma)) AND btrim(ten) <> '' AND phien_ban >= 1),
  ADD CONSTRAINT sop_trang_thai CHECK (trang_thai IN ('NHAP','DA_PHAT_HANH','NGUNG_SU_DUNG')),
  ADD CONSTRAINT sop_loai CHECK (loai_nghiep_vu IN ('CHUA_PHAN_LOAI','THANH_TOAN','TAM_UNG','HOAN_UNG','THU_HOI','CHI_BO_SUNG')),
  ADD CONSTRAINT sop_cau_hinh CHECK (
    jsonb_typeof(chung_tu_can_nop) = 'array' AND jsonb_typeof(cac_buoc_xu_ly) = 'array'
    AND jsonb_typeof(tham_chieu_nguon) = 'object'
    AND (loai_nghiep_vu = 'TAM_UNG' OR sop_hoan_ung_id IS NULL)
    AND (loai_nghiep_vu = 'HOAN_UNG' OR (sop_thu_hoi_id IS NULL AND sop_chi_bo_sung_id IS NULL AND NOT cho_phep_hoan_tung_phan))
  );

CREATE UNIQUE INDEX sop_mot_ban_nhap ON ke_toan.sop_ke_toan(company_id, ma) WHERE trang_thai = 'NHAP';
CREATE UNIQUE INDEX sop_mot_ban_phat_hanh ON ke_toan.sop_ke_toan(company_id, ma) WHERE trang_thai = 'DA_PHAT_HANH';

CREATE FUNCTION ke_toan.kiem_tra_sop() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (OLD.id, OLD.company_id, OLD.ma, OLD.phien_ban) IS DISTINCT FROM (NEW.id, NEW.company_id, NEW.ma, NEW.phien_ban)
      OR (OLD.trang_thai <> 'NHAP' AND (
        OLD.trang_thai <> 'DA_PHAT_HANH' OR NEW.trang_thai <> 'NGUNG_SU_DUNG'
        OR (to_jsonb(OLD) - 'trang_thai' - 'updated_at') <> (to_jsonb(NEW) - 'trang_thai' - 'updated_at')
      )) THEN RAISE EXCEPTION 'Phiên bản SOP đã khóa'; END IF;
  END IF;
  IF NEW.trang_thai = 'DA_PHAT_HANH' AND (
    NEW.loai_nghiep_vu = 'CHUA_PHAN_LOAI' OR jsonb_array_length(NEW.cac_buoc_xu_ly) = 0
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
CREATE TRIGGER trg_kiem_tra_sop BEFORE INSERT OR UPDATE ON ke_toan.sop_ke_toan
  FOR EACH ROW EXECUTE FUNCTION ke_toan.kiem_tra_sop();

INSERT INTO phan_quyen.quyen (phan_he, hanh_dong, ten_quyen, pham_vi, updated_at)
VALUES ('ACCOUNTING_SOP','VIEW','Xem SOP kế toán','ALL',CURRENT_TIMESTAMP),
       ('ACCOUNTING_SOP','MANAGE','Quản lý SOP kế toán','ALL',CURRENT_TIMESTAMP)
ON CONFLICT (phan_he,hanh_dong) DO NOTHING;

COMMIT;

