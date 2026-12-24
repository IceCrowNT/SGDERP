BEGIN;
-- AlterTable
ALTER TABLE "hop_dong"."tep_hop_dong" ADD COLUMN     "go_luc" TIMESTAMPTZ(3),
ADD COLUMN     "luot_xu_ly_id" INTEGER,
ADD COLUMN     "nhom_tai_lieu" UUID,
ADD COLUMN     "tep_xem_truoc_id" INTEGER;

-- CreateIndex
CREATE INDEX "tep_hop_dong_hop_dong_id_nhom_tai_lieu_id_idx" ON "hop_dong"."tep_hop_dong"("hop_dong_id", "nhom_tai_lieu", "id");

-- AddForeignKey
ALTER TABLE "hop_dong"."tep_hop_dong" ADD CONSTRAINT "hd_tep_luot_fk" FOREIGN KEY ("luot_xu_ly_id", "hop_dong_id", "company_id") REFERENCES "hop_dong"."luot_xu_ly_hop_dong"("id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "hop_dong"."tep_hop_dong" ADD CONSTRAINT "hd_tep_xem_truoc_fk" FOREIGN KEY ("tep_xem_truoc_id", "hop_dong_id", "company_id") REFERENCES "hop_dong"."tep_hop_dong"("id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Tài liệu tham khảo thuộc hồ sơ, độc lập với phụ lục và các bản trình ký.
ALTER TABLE hop_dong.tep_hop_dong
    DROP CONSTRAINT hd_tep_lien_ket,
    ADD CONSTRAINT hd_tep_lien_ket CHECK (
        (loai_tep IN ('NGUON', 'LAM_VIEC', 'PDF_TRINH', 'TAI_LIEU_KEM', 'PDF_TAI_LIEU_KEM') AND phien_ban_id IS NULL AND phien_ban_da_duyet_id IS NULL)
        OR (loai_tep IN ('PHU_LUC', 'CHUNG_TU') AND phien_ban_id IS NOT NULL AND phien_ban_da_duyet_id IS NULL)
        OR (loai_tep IN ('KY_NHAY', 'BAN_KY', 'BAO_CAO_DOI_CHIEU') AND phien_ban_id IS NULL AND phien_ban_da_duyet_id IS NOT NULL)
    ),
    ADD CONSTRAINT hd_tep_tai_lieu_kem CHECK (
        (loai_tep = 'TAI_LIEU_KEM') = (nhom_tai_lieu IS NOT NULL)
        AND (loai_tep = 'TAI_LIEU_KEM' OR (luot_xu_ly_id IS NULL AND go_luc IS NULL AND tep_xem_truoc_id IS NULL))
        AND (tep_xem_truoc_id IS NULL OR tep_xem_truoc_id <> id)
        AND (loai_tep <> 'PDF_TAI_LIEU_KEM' OR loai_mime = 'application/pdf')
    );

COMMIT;
