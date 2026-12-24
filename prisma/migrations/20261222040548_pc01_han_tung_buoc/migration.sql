BEGIN;

-- AlterTable
ALTER TABLE "hop_dong"."luot_xu_ly_hop_dong" ADD COLUMN     "han_xu_ly_id" INTEGER;

-- CreateTable
CREATE TABLE "hop_dong"."cau_hinh_han_hop_dong" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "so_ngay_tung_buoc" JSONB NOT NULL,
    "tai_khoan_tao_id" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cau_hinh_han_hop_dong_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hop_dong"."han_xu_ly_hop_dong" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "hop_dong_id" INTEGER NOT NULL,
    "phien_ban_id" INTEGER NOT NULL,
    "dot_xu_ly" INTEGER NOT NULL,
    "buoc" VARCHAR(32) NOT NULL,
    "nhanh" VARCHAR(32) NOT NULL,
    "cau_hinh_han_id" INTEGER,
    "so_ngay" SMALLINT NOT NULL,
    "thu_bay_ca_ngay" BOOLEAN NOT NULL,
    "bat_dau_luc" TIMESTAMPTZ(3) NOT NULL,
    "den_han_luc" TIMESTAMPTZ(3) NOT NULL,
    "ket_thuc_luc" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "han_xu_ly_hop_dong_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cau_hinh_han_hop_dong_company_id_id_idx" ON "hop_dong"."cau_hinh_han_hop_dong"("company_id", "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "cau_hinh_han_hop_dong_id_company_id_key" ON "hop_dong"."cau_hinh_han_hop_dong"("id", "company_id");

-- CreateIndex
CREATE UNIQUE INDEX "hd_han_nhanh_key" ON "hop_dong"."han_xu_ly_hop_dong"("company_id", "hop_dong_id", "phien_ban_id", "dot_xu_ly", "buoc", "nhanh");

-- CreateIndex
CREATE UNIQUE INDEX "hd_han_luot_key" ON "hop_dong"."han_xu_ly_hop_dong"("id", "company_id", "hop_dong_id", "phien_ban_id", "dot_xu_ly", "buoc");

-- CreateIndex
CREATE INDEX "hd_luot_han_nguoi_idx" ON "hop_dong"."luot_xu_ly_hop_dong"("han_xu_ly_id", "tai_khoan_nhan_id");

-- AddForeignKey
ALTER TABLE "hop_dong"."cau_hinh_han_hop_dong" ADD CONSTRAINT "cau_hinh_han_hop_dong_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "hop_dong"."cau_hinh_han_hop_dong" ADD CONSTRAINT "hd_cau_hinh_han_tao_fk" FOREIGN KEY ("tai_khoan_tao_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "hop_dong"."han_xu_ly_hop_dong" ADD CONSTRAINT "han_xu_ly_hop_dong_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "hop_dong"."han_xu_ly_hop_dong" ADD CONSTRAINT "hd_han_cau_hinh_fk" FOREIGN KEY ("cau_hinh_han_id", "company_id") REFERENCES "hop_dong"."cau_hinh_han_hop_dong"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "hop_dong"."han_xu_ly_hop_dong" ADD CONSTRAINT "hd_han_phien_ban_fk" FOREIGN KEY ("phien_ban_id", "hop_dong_id", "company_id") REFERENCES "hop_dong"."phien_ban_hop_dong"("id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "hop_dong"."luot_xu_ly_hop_dong" ADD CONSTRAINT "hd_luot_han_fk" FOREIGN KEY ("han_xu_ly_id", "company_id", "hop_dong_id", "phien_ban_id", "dot_xu_ly", "buoc") REFERENCES "hop_dong"."han_xu_ly_hop_dong"("id", "company_id", "hop_dong_id", "phien_ban_id", "dot_xu_ly", "buoc") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "hop_dong"."cau_hinh_han_hop_dong" ADD CONSTRAINT "hd_han_day_du" CHECK (
    jsonb_typeof(so_ngay_tung_buoc) = 'object'
    AND so_ngay_tung_buoc ?& ARRAY['CHO_TRUONG_BO_PHAN', 'CHO_TRUONG_PHONG', 'CHO_DUYET_KHDT', 'CHO_DUYET_BQLDA', 'THAM_DINH_PHAP_CHE', 'KE_TOAN_TRUONG', 'TRUONG_PHONG_KE_TOAN', 'LAI_PHAP_CHE', 'LAI_KE_TOAN_TRUONG', 'LAI_TRUONG_PHONG_KE_TOAN', 'DUYET_DONG_THOI']
    AND so_ngay_tung_buoc - ARRAY['CHO_TRUONG_BO_PHAN', 'CHO_TRUONG_PHONG', 'CHO_DUYET_KHDT', 'CHO_DUYET_BQLDA', 'THAM_DINH_PHAP_CHE', 'KE_TOAN_TRUONG', 'TRUONG_PHONG_KE_TOAN', 'LAI_PHAP_CHE', 'LAI_KE_TOAN_TRUONG', 'LAI_TRUONG_PHONG_KE_TOAN', 'DUYET_DONG_THOI'] = '{}'::jsonb
    AND NOT jsonb_path_exists(so_ngay_tung_buoc, '$.* ? (@.type() != "number" || @ < 1 || @ > 32767 || @ != @.floor())')
);

ALTER TABLE "hop_dong"."han_xu_ly_hop_dong" ADD CONSTRAINT "hd_han_thoi_gian" CHECK (
    dot_xu_ly > 0 AND so_ngay > 0 AND den_han_luc > bat_dau_luc
    AND (ket_thuc_luc IS NULL OR ket_thuc_luc >= bat_dau_luc)
);

INSERT INTO phan_quyen.quyen (phan_he, hanh_dong, ten_quyen, pham_vi, updated_at)
VALUES ('CONTRACT', 'MANAGE_DEADLINES', 'Cài đặt hạn xử lý hợp đồng', 'ALL', now())
ON CONFLICT (phan_he, hanh_dong) DO NOTHING;

COMMIT;
