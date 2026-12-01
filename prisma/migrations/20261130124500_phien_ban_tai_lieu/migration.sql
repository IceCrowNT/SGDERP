-- CreateTable
CREATE TABLE "chung"."phien_ban_tai_lieu" (
    "id" SERIAL NOT NULL,
    "tai_lieu_id" INTEGER NOT NULL,
    "company_id" INTEGER NOT NULL,
    "nguoi_luu_id" INTEGER NOT NULL,
    "khoa_nguon" UUID NOT NULL,
    "khoa_luu_tru" UUID NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "kich_thuoc" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "phien_ban_tai_lieu_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "phien_ban_tai_lieu_khoa_luu_tru_key" ON "chung"."phien_ban_tai_lieu"("khoa_luu_tru");

-- CreateIndex
CREATE INDEX "phien_ban_tai_lieu_tai_lieu_id_id_idx" ON "chung"."phien_ban_tai_lieu"("tai_lieu_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "phien_ban_tai_lieu_tai_lieu_id_khoa_nguon_key" ON "chung"."phien_ban_tai_lieu"("tai_lieu_id", "khoa_nguon");

-- CreateIndex
CREATE UNIQUE INDEX "tai_lieu_id_company_id_key" ON "chung"."tai_lieu"("id", "company_id");

-- AddForeignKey
ALTER TABLE "chung"."phien_ban_tai_lieu" ADD CONSTRAINT "phien_ban_tai_lieu_tai_lieu_id_company_id_fkey" FOREIGN KEY ("tai_lieu_id", "company_id") REFERENCES "chung"."tai_lieu"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chung"."phien_ban_tai_lieu" ADD CONSTRAINT "phien_ban_tai_lieu_nguoi_luu_id_company_id_fkey" FOREIGN KEY ("nguoi_luu_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

