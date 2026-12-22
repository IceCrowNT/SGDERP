ALTER TABLE "hop_dong"."hop_dong"
    ADD COLUMN "luong_duyet_noi_bo" VARCHAR(12),
    ADD CONSTRAINT "hd_luong_duyet_noi_bo" CHECK ("luong_duyet_noi_bo" IN ('THONG_THUONG', 'QUA_BQLDA'));
