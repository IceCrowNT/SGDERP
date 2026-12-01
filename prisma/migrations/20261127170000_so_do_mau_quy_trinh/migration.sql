BEGIN;
ALTER TABLE "quy_trinh"."mau_quy_trinh" ADD COLUMN "so_do" JSONB;
ALTER TYPE "quy_trinh"."CachChonNguoiQuyTrinh" ADD VALUE 'REQUESTER';
COMMIT;
