BEGIN;
-- AlterTable
ALTER TABLE "chung"."tai_lieu" ADD COLUMN     "khu_vuc" VARCHAR(32) NOT NULL DEFAULT 'chung',
ADD COLUMN     "thu_muc_id" INTEGER;

-- CreateTable
CREATE TABLE "chung"."khu_vuc_tai_lieu" (
    "company_id" INTEGER NOT NULL,
    "ma" VARCHAR(32) NOT NULL,
    "phong_ban_id" INTEGER,
    "chu_so_huu_id" INTEGER,

    CONSTRAINT "khu_vuc_tai_lieu_pkey" PRIMARY KEY ("company_id","ma")
);

-- CreateTable
CREATE TABLE "chung"."thu_muc_tai_lieu" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "khu_vuc" VARCHAR(32) NOT NULL,
    "parent_id" INTEGER,
    "ten" VARCHAR(160) NOT NULL,

    CONSTRAINT "thu_muc_tai_lieu_pkey" PRIMARY KEY ("id")
);

INSERT INTO chung.khu_vuc_tai_lieu(company_id, ma) SELECT id, 'chung' FROM chung.cong_ty;
ALTER TABLE chung.khu_vuc_tai_lieu ADD CHECK (
  (ma='chung' AND phong_ban_id IS NULL AND chu_so_huu_id IS NULL) OR
  (phong_ban_id IS NOT NULL AND ma='phong-' || phong_ban_id::text AND chu_so_huu_id IS NULL) OR
  (chu_so_huu_id IS NOT NULL AND ma='user-' || chu_so_huu_id::text AND phong_ban_id IS NULL)
);
ALTER TABLE chung.thu_muc_tai_lieu ADD CHECK (length(trim(ten))>0 AND (parent_id IS NULL OR parent_id<id));
CREATE UNIQUE INDEX thu_muc_cung_cap_ten ON chung.thu_muc_tai_lieu(company_id,khu_vuc,coalesce(parent_id,0),lower(ten));
INSERT INTO phan_quyen.quyen(phan_he,hanh_dong,ten_quyen,pham_vi,updated_at)
VALUES ('DOCUMENT_COLLAB','MANAGE','Chỉnh sửa tài liệu của phòng','ALL',CURRENT_TIMESTAMP)
ON CONFLICT (phan_he,hanh_dong) DO NOTHING;

-- CreateIndex
CREATE INDEX "thu_muc_tai_lieu_company_id_khu_vuc_parent_id_idx" ON "chung"."thu_muc_tai_lieu"("company_id", "khu_vuc", "parent_id");

-- CreateIndex
CREATE UNIQUE INDEX "thu_muc_tai_lieu_id_company_id_khu_vuc_key" ON "chung"."thu_muc_tai_lieu"("id", "company_id", "khu_vuc");

-- CreateIndex
CREATE INDEX "tai_lieu_company_id_khu_vuc_thu_muc_id_deleted_at_idx" ON "chung"."tai_lieu"("company_id", "khu_vuc", "thu_muc_id", "deleted_at");

-- AddForeignKey
ALTER TABLE "chung"."khu_vuc_tai_lieu" ADD CONSTRAINT "khu_vuc_tai_lieu_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chung"."khu_vuc_tai_lieu" ADD CONSTRAINT "khu_vuc_tai_lieu_phong_ban_id_company_id_fkey" FOREIGN KEY ("phong_ban_id", "company_id") REFERENCES "chung"."phong_ban"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "chung"."khu_vuc_tai_lieu" ADD CONSTRAINT "khu_vuc_tai_lieu_chu_so_huu_id_company_id_fkey" FOREIGN KEY ("chu_so_huu_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "chung"."thu_muc_tai_lieu" ADD CONSTRAINT "thu_muc_tai_lieu_company_id_khu_vuc_fkey" FOREIGN KEY ("company_id", "khu_vuc") REFERENCES "chung"."khu_vuc_tai_lieu"("company_id", "ma") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "chung"."thu_muc_tai_lieu" ADD CONSTRAINT "thu_muc_tai_lieu_parent_id_company_id_khu_vuc_fkey" FOREIGN KEY ("parent_id", "company_id", "khu_vuc") REFERENCES "chung"."thu_muc_tai_lieu"("id", "company_id", "khu_vuc") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "chung"."tai_lieu" ADD CONSTRAINT "tai_lieu_company_id_khu_vuc_fkey" FOREIGN KEY ("company_id", "khu_vuc") REFERENCES "chung"."khu_vuc_tai_lieu"("company_id", "ma") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "chung"."tai_lieu" ADD CONSTRAINT "tai_lieu_thu_muc_id_company_id_khu_vuc_fkey" FOREIGN KEY ("thu_muc_id", "company_id", "khu_vuc") REFERENCES "chung"."thu_muc_tai_lieu"("id", "company_id", "khu_vuc") ON DELETE RESTRICT ON UPDATE RESTRICT;


COMMIT;
