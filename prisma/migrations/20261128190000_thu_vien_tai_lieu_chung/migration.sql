-- CreateTable
CREATE TABLE "chung"."tai_lieu" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "nguoi_tao_id" INTEGER NOT NULL,
    "ten" VARCHAR(255) NOT NULL,
    "ten_tep_goc" VARCHAR(255) NOT NULL,
    "khoa_luu_tru" UUID NOT NULL,
    "ma_yeu_cau" UUID NOT NULL,
    "loai_mime" VARCHAR(150) NOT NULL,
    "kich_thuoc" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "nguoi_xoa_id" INTEGER,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tai_lieu_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tai_lieu_khoa_luu_tru_key" ON "chung"."tai_lieu"("khoa_luu_tru");

-- CreateIndex
CREATE INDEX "tai_lieu_company_id_deleted_at_created_at_id_idx" ON "chung"."tai_lieu"("company_id", "deleted_at", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tai_lieu_company_id_nguoi_tao_id_ma_yeu_cau_key" ON "chung"."tai_lieu"("company_id", "nguoi_tao_id", "ma_yeu_cau");

-- AddForeignKey
ALTER TABLE "chung"."tai_lieu" ADD CONSTRAINT "tai_lieu_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chung"."tai_lieu" ADD CONSTRAINT "tai_lieu_nguoi_tao_id_company_id_fkey" FOREIGN KEY ("nguoi_tao_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "chung"."tai_lieu" ADD CONSTRAINT "tai_lieu_nguoi_xoa_id_company_id_fkey" FOREIGN KEY ("nguoi_xoa_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE chung.tai_lieu
  ADD CHECK (kich_thuoc BETWEEN 1 AND 10485760 AND length(btrim(ten)) > 0),
  ADD CHECK ((deleted_at IS NULL) = (nguoi_xoa_id IS NULL));

INSERT INTO phan_quyen.quyen (phan_he,hanh_dong,ten_quyen,pham_vi,updated_at)
VALUES ('DOCUMENTS','VIEW','Sử dụng tài liệu chung','ALL',CURRENT_TIMESTAMP),
       ('DOCUMENTS','MANAGE','Quản lý tài liệu chung','ALL',CURRENT_TIMESTAMP)
ON CONFLICT (phan_he,hanh_dong) DO NOTHING;
