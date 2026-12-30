ALTER TABLE "khong_gian_3d"."vat_the_3d"
  ADD COLUMN "mau_ghe" VARCHAR(10),
  ADD CONSTRAINT "vat_the_3d_mau_ghe_check" CHECK (
    "mau_ghe" IS NULL OR (
      "loai_vat_the" = 'BAN' AND "mau_hien_thi" = 'MAC_DINH' AND "mau_ghe" IN ('XAM', 'HONG')
    )
  );
