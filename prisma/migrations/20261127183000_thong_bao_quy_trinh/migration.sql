BEGIN;
ALTER TYPE "cong_viec"."LoaiThongBaoCongViec" ADD VALUE 'BUOC_QUY_TRINH';
ALTER TYPE "cong_viec"."LoaiThongBaoCongViec" ADD VALUE 'KET_QUA_QUY_TRINH';
ALTER TYPE "cong_viec"."LoaiThongBaoCongViec" ADD VALUE 'QUY_TRINH_TAM_DUNG';

CREATE UNIQUE INDEX "qt_event_record_company_key"
    ON "quy_trinh"."lich_su_quy_trinh" ("id", "ho_so_quy_trinh_id", "company_id");
ALTER TABLE "cong_viec"."thong_bao_cong_viec"
    ALTER COLUMN "cong_viec_id" DROP NOT NULL,
    ALTER COLUMN "version_su_kien" DROP NOT NULL,
    ADD COLUMN "ho_so_quy_trinh_id" INTEGER,
    ADD COLUMN "lich_su_quy_trinh_id" INTEGER,
    ADD CONSTRAINT "qt_notification_record_fk" FOREIGN KEY ("ho_so_quy_trinh_id", "company_id")
        REFERENCES "quy_trinh"."ho_so_quy_trinh" ("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT "qt_notification_event_fk" FOREIGN KEY ("lich_su_quy_trinh_id", "ho_so_quy_trinh_id", "company_id")
        REFERENCES "quy_trinh"."lich_su_quy_trinh" ("id", "ho_so_quy_trinh_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT "notification_event_source_check" CHECK (
        ("cong_viec_id" IS NOT NULL AND "version_su_kien" IS NOT NULL AND "ho_so_quy_trinh_id" IS NULL AND "lich_su_quy_trinh_id" IS NULL
            AND "loai"::text NOT IN ('BUOC_QUY_TRINH', 'KET_QUA_QUY_TRINH', 'QUY_TRINH_TAM_DUNG'))
        OR ("cong_viec_id" IS NULL AND "version_su_kien" IS NULL AND "ho_so_quy_trinh_id" IS NOT NULL AND "lich_su_quy_trinh_id" IS NOT NULL
            AND "loai"::text IN ('BUOC_QUY_TRINH', 'KET_QUA_QUY_TRINH', 'QUY_TRINH_TAM_DUNG'))
    );
CREATE UNIQUE INDEX "qt_notification_key" ON "cong_viec"."thong_bao_cong_viec" ("lich_su_quy_trinh_id", "tai_khoan_nhan_id");
CREATE INDEX "qt_notification_record_idx" ON "cong_viec"."thong_bao_cong_viec" ("ho_so_quy_trinh_id", "company_id");
COMMIT;
