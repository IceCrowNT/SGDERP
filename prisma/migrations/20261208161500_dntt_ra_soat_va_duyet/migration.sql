BEGIN;
-- AlterTable
ALTER TABLE "ke_toan"."de_nghi_ke_toan" ADD COLUMN     "phieu_de_xuat_id" INTEGER,
ADD COLUMN     "so_tien_de_nghi" DECIMAL(18,0);

-- AlterTable
ALTER TABLE "ke_toan"."dong_chi_phi_de_nghi" ADD COLUMN     "don_gia" VARCHAR(60),
ADD COLUMN     "so_luong" VARCHAR(60);

-- CreateTable
CREATE TABLE "ke_toan"."luot_duyet_de_nghi" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "de_nghi_id" INTEGER NOT NULL,
    "tai_khoan_id" INTEGER NOT NULL,
    "nhan_su_id" INTEGER,
    "lan_trinh" INTEGER NOT NULL,
    "buoc" VARCHAR(20) NOT NULL,
    "quyet_dinh" VARCHAR(16) NOT NULL,
    "ho_ten" VARCHAR(255) NOT NULL,
    "ly_do" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "luot_duyet_de_nghi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "luot_duyet_de_nghi_de_nghi_id_lan_trinh_buoc_key" ON "ke_toan"."luot_duyet_de_nghi"("de_nghi_id", "lan_trinh", "buoc");

-- AddForeignKey
ALTER TABLE "ke_toan"."de_nghi_ke_toan" ADD CONSTRAINT "de_nghi_ke_toan_phieu_de_xuat_id_company_id_fkey" FOREIGN KEY ("phieu_de_xuat_id", "company_id") REFERENCES "quy_trinh"."ho_so_quy_trinh"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ke_toan"."luot_duyet_de_nghi" ADD CONSTRAINT "luot_duyet_de_nghi_de_nghi_id_company_id_fkey" FOREIGN KEY ("de_nghi_id", "company_id") REFERENCES "ke_toan"."de_nghi_ke_toan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ke_toan"."luot_duyet_de_nghi" ADD CONSTRAINT "luot_duyet_de_nghi_tai_khoan_id_company_id_fkey" FOREIGN KEY ("tai_khoan_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE ke_toan.de_nghi_ke_toan DROP CONSTRAINT dntt_trang_thai,
  ADD CONSTRAINT dntt_trang_thai CHECK (
    (trang_thai='NHAP' AND lan_trinh=0 AND gui_luc IS NULL) OR
    (trang_thai IN ('CHO_KIEM_TRA','TRUONG_PHONG','KE_TOAN','KE_TOAN_TRUONG','GIAM_DOC','DA_DUYET','BO_SUNG') AND lan_trinh>0 AND gui_luc IS NOT NULL)),
  ADD CHECK (so_tien_de_nghi >= 0);
INSERT INTO phan_quyen.quyen (phan_he,hanh_dong,ten_quyen,pham_vi,updated_at) VALUES
 ('PAYMENT_ACCOUNTANT','MANAGE','Duyệt ĐNTT · Kế toán','ALL',now()),
 ('PAYMENT_CHIEF','MANAGE','Duyệt ĐNTT · Kế toán trưởng','ALL',now()),
 ('PAYMENT_DIRECTOR','MANAGE','Duyệt ĐNTT · Giám đốc','ALL',now())
ON CONFLICT (phan_he,hanh_dong) DO NOTHING;
COMMIT;
