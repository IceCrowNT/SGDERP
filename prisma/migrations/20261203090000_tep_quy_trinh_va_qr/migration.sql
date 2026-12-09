BEGIN;

CREATE TABLE "quy_trinh"."tep_quy_trinh" (
  "id" SERIAL PRIMARY KEY,
  "company_id" INTEGER NOT NULL,
  "ho_so_quy_trinh_id" INTEGER NOT NULL,
  "buoc_xu_ly_quy_trinh_id" INTEGER,
  "phien_ban_luc_them" TIMESTAMP(3) NOT NULL,
  "tai_khoan_tao_id" INTEGER NOT NULL,
  "ma_yeu_cau" UUID NOT NULL,
  "khoa_luu_tru" UUID NOT NULL UNIQUE,
  "ten_tep_goc" VARCHAR(200) NOT NULL,
  "loai_mime" VARCHAR(150) NOT NULL,
  "kich_thuoc" INTEGER NOT NULL CHECK ("kich_thuoc" BETWEEN 1 AND 10485760),
  "sha256" CHAR(64) NOT NULL CHECK ("sha256" ~ '^[a-f0-9]{64}$'),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("ho_so_quy_trinh_id", "ma_yeu_cau"),
  FOREIGN KEY ("ho_so_quy_trinh_id", "company_id") REFERENCES "quy_trinh"."ho_so_quy_trinh" ("id","company_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("buoc_xu_ly_quy_trinh_id", "ho_so_quy_trinh_id", "company_id") REFERENCES "quy_trinh"."buoc_xu_ly_quy_trinh" ("id","ho_so_quy_trinh_id","company_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("tai_khoan_tao_id","company_id") REFERENCES "chung"."tai_khoan" ("id","company_id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

COMMIT;
