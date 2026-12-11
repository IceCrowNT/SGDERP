BEGIN;
-- AlterTable
ALTER TABLE "ke_toan"."de_nghi_ke_toan" ADD COLUMN     "nha_cung_cap_id" INTEGER;

-- CreateTable
CREATE TABLE "ke_toan"."nha_cung_cap" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "ten" VARCHAR(255) NOT NULL,
    "dia_chi" VARCHAR(500) NOT NULL DEFAULT '',
    "ma_so_thue" VARCHAR(50),
    "so_dien_thoai" VARCHAR(50) NOT NULL DEFAULT '',
    "email" VARCHAR(255) NOT NULL DEFAULT '',
    "so_tk_1" VARCHAR(100),
    "ngan_hang_1" VARCHAR(255),
    "so_tk_2" VARCHAR(100),
    "ngan_hang_2" VARCHAR(255),
    "so_tk_3" VARCHAR(100),
    "ngan_hang_3" VARCHAR(255),
    "dang_su_dung" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "nha_cung_cap_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "nha_cung_cap_id_company_id_key" ON "ke_toan"."nha_cung_cap"("id", "company_id");

-- CreateIndex
CREATE UNIQUE INDEX "nha_cung_cap_company_id_ma_so_thue_key" ON "ke_toan"."nha_cung_cap"("company_id", "ma_so_thue");

-- AddForeignKey
ALTER TABLE "ke_toan"."nha_cung_cap" ADD CONSTRAINT "nha_cung_cap_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ke_toan"."de_nghi_ke_toan" ADD CONSTRAINT "de_nghi_ke_toan_nha_cung_cap_id_company_id_fkey" FOREIGN KEY ("nha_cung_cap_id", "company_id") REFERENCES "ke_toan"."nha_cung_cap"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE ke_toan.nha_cung_cap
  ADD CHECK ((so_tk_1 IS NULL) = (ngan_hang_1 IS NULL)),
  ADD CHECK ((so_tk_2 IS NULL) = (ngan_hang_2 IS NULL)),
  ADD CHECK ((so_tk_3 IS NULL) = (ngan_hang_3 IS NULL));
INSERT INTO phan_quyen.quyen (phan_he,hanh_dong,ten_quyen,pham_vi,updated_at)
VALUES ('SUPPLIERS','MANAGE','Quản lý nhà cung cấp','ALL',now())
ON CONFLICT (phan_he,hanh_dong) DO NOTHING;
COMMIT;
