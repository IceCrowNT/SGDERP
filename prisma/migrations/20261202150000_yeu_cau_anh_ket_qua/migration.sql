ALTER TABLE "cong_viec"."cong_viec_ho_tro"
  ADD COLUMN "yeu_cau_anh_ket_qua" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "cv_anh_can_nghiem_thu" CHECK (NOT "yeu_cau_anh_ket_qua" OR "nghiem_thu_bat_buoc");
