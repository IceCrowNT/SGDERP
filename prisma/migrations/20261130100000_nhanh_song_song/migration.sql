BEGIN;
-- AlterTable
ALTER TABLE "quy_trinh"."buoc_xu_ly_quy_trinh" ADD COLUMN     "nhanh_song_song_id" INTEGER;

-- CreateTable
CREATE TABLE "quy_trinh"."luot_song_song" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "ho_so_quy_trinh_id" INTEGER NOT NULL,
    "nut_tach_id" VARCHAR(100) NOT NULL,
    "nut_hop_id" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "ket_thuc_luc" TIMESTAMP(3),

    CONSTRAINT "luot_song_song_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quy_trinh"."nhanh_song_song" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "ho_so_quy_trinh_id" INTEGER NOT NULL,
    "luot_song_song_id" INTEGER NOT NULL,
    "canh_id" VARCHAR(100) NOT NULL,
    "ten" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "da_den_luc" TIMESTAMP(3),

    CONSTRAINT "nhanh_song_song_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "luot_song_song_ho_so_quy_trinh_id_company_id_idx" ON "quy_trinh"."luot_song_song"("ho_so_quy_trinh_id", "company_id");

-- CreateIndex
CREATE UNIQUE INDEX "luot_song_song_id_ho_so_quy_trinh_id_company_id_key" ON "quy_trinh"."luot_song_song"("id", "ho_so_quy_trinh_id", "company_id");

-- CreateIndex
CREATE UNIQUE INDEX "nhanh_song_song_id_ho_so_quy_trinh_id_company_id_key" ON "quy_trinh"."nhanh_song_song"("id", "ho_so_quy_trinh_id", "company_id");

-- CreateIndex
CREATE UNIQUE INDEX "nhanh_song_song_luot_song_song_id_canh_id_key" ON "quy_trinh"."nhanh_song_song"("luot_song_song_id", "canh_id");

-- AddForeignKey
ALTER TABLE "quy_trinh"."buoc_xu_ly_quy_trinh" ADD CONSTRAINT "buoc_xu_ly_quy_trinh_nhanh_song_song_id_ho_so_quy_trinh_id_fkey" FOREIGN KEY ("nhanh_song_song_id", "ho_so_quy_trinh_id", "company_id") REFERENCES "quy_trinh"."nhanh_song_song"("id", "ho_so_quy_trinh_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "quy_trinh"."luot_song_song" ADD CONSTRAINT "luot_song_song_ho_so_quy_trinh_id_company_id_fkey" FOREIGN KEY ("ho_so_quy_trinh_id", "company_id") REFERENCES "quy_trinh"."ho_so_quy_trinh"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "quy_trinh"."nhanh_song_song" ADD CONSTRAINT "nhanh_song_song_ho_so_quy_trinh_id_company_id_fkey" FOREIGN KEY ("ho_so_quy_trinh_id", "company_id") REFERENCES "quy_trinh"."ho_so_quy_trinh"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "quy_trinh"."nhanh_song_song" ADD CONSTRAINT "nhanh_song_song_luot_song_song_id_ho_so_quy_trinh_id_compa_fkey" FOREIGN KEY ("luot_song_song_id", "ho_so_quy_trinh_id", "company_id") REFERENCES "quy_trinh"."luot_song_song"("id", "ho_so_quy_trinh_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Preserve the serial invariant; parallel work has one open step per branch.
DROP INDEX quy_trinh.ho_so_mot_buoc_dang_xu_ly;
CREATE UNIQUE INDEX ho_so_mot_buoc_dang_xu_ly ON quy_trinh.buoc_xu_ly_quy_trinh(ho_so_quy_trinh_id)
 WHERE trang_thai IN ('PENDING','BLOCKED') AND nhanh_song_song_id IS NULL;
CREATE UNIQUE INDEX nhanh_mot_buoc_dang_xu_ly ON quy_trinh.buoc_xu_ly_quy_trinh(nhanh_song_song_id)
 WHERE trang_thai IN ('PENDING','BLOCKED') AND nhanh_song_song_id IS NOT NULL;
CREATE UNIQUE INDEX ho_so_mot_luot_song_song ON quy_trinh.luot_song_song(ho_so_quy_trinh_id) WHERE ket_thuc_luc IS NULL;

CREATE FUNCTION quy_trinh.kiem_tra_buoc_song_song() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.trang_thai NOT IN ('PENDING','BLOCKED') THEN RETURN NEW; END IF;
 PERFORM id FROM quy_trinh.ho_so_quy_trinh WHERE id=NEW.ho_so_quy_trinh_id FOR UPDATE;
 IF NEW.nhanh_song_song_id IS NULL THEN
   IF EXISTS(SELECT 1 FROM quy_trinh.luot_song_song WHERE ho_so_quy_trinh_id=NEW.ho_so_quy_trinh_id AND ket_thuc_luc IS NULL) THEN
     RAISE EXCEPTION 'Phải chờ đủ các nhánh trước khi mở bước tiếp theo';
   END IF;
 ELSE
   IF NOT EXISTS(SELECT 1 FROM quy_trinh.nhanh_song_song n JOIN quy_trinh.luot_song_song l ON l.id=n.luot_song_song_id
     WHERE n.id=NEW.nhanh_song_song_id AND n.ho_so_quy_trinh_id=NEW.ho_so_quy_trinh_id AND n.company_id=NEW.company_id AND n.da_den_luc IS NULL AND l.ket_thuc_luc IS NULL) THEN
     RAISE EXCEPTION 'Nhánh đã kết thúc hoặc không thuộc hồ sơ';
   END IF;
   IF EXISTS(SELECT 1 FROM quy_trinh.buoc_xu_ly_quy_trinh WHERE ho_so_quy_trinh_id=NEW.ho_so_quy_trinh_id AND id<>NEW.id AND nhanh_song_song_id IS NULL AND trang_thai IN ('PENDING','BLOCKED')) THEN
     RAISE EXCEPTION 'Không mở nhánh khi bước tuần tự còn hoạt động';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER buoc_song_song_hop_le BEFORE INSERT OR UPDATE ON quy_trinh.buoc_xu_ly_quy_trinh FOR EACH ROW EXECUTE FUNCTION quy_trinh.kiem_tra_buoc_song_song();

CREATE FUNCTION quy_trinh.bao_ve_luot_song_song() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Giữ lịch sử lượt song song'; END IF;
 PERFORM id FROM quy_trinh.ho_so_quy_trinh WHERE id=NEW.ho_so_quy_trinh_id FOR UPDATE;
 IF TG_OP='UPDATE' THEN
   IF (NEW.id,NEW.company_id,NEW.ho_so_quy_trinh_id,NEW.nut_tach_id,NEW.nut_hop_id,NEW.created_at) IS DISTINCT FROM
      (OLD.id,OLD.company_id,OLD.ho_so_quy_trinh_id,OLD.nut_tach_id,OLD.nut_hop_id,OLD.created_at) OR OLD.ket_thuc_luc IS NOT NULL THEN
     RAISE EXCEPTION 'Lượt song song đã kết thúc hoặc thay đổi định danh';
   END IF;
   IF NEW.ket_thuc_luc IS NOT NULL AND NOT EXISTS(SELECT 1 FROM quy_trinh.ho_so_quy_trinh WHERE id=NEW.ho_so_quy_trinh_id AND trang_thai='CANCELLED') AND
     ((SELECT count(*) FROM quy_trinh.nhanh_song_song WHERE luot_song_song_id=NEW.id)<2 OR EXISTS(SELECT 1 FROM quy_trinh.nhanh_song_song WHERE luot_song_song_id=NEW.id AND da_den_luc IS NULL)) THEN
     RAISE EXCEPTION 'Chưa đủ các nhánh tại điểm hợp';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER luot_song_song_bat_bien BEFORE INSERT OR UPDATE OR DELETE ON quy_trinh.luot_song_song FOR EACH ROW EXECUTE FUNCTION quy_trinh.bao_ve_luot_song_song();

CREATE FUNCTION quy_trinh.bao_ve_nhanh_song_song() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Giữ lịch sử nhánh song song'; END IF;
 PERFORM id FROM quy_trinh.ho_so_quy_trinh WHERE id=NEW.ho_so_quy_trinh_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM quy_trinh.luot_song_song WHERE id=NEW.luot_song_song_id AND ket_thuc_luc IS NULL) THEN RAISE EXCEPTION 'Lượt song song đã kết thúc'; END IF;
 IF TG_OP='UPDATE' AND ((NEW.id,NEW.company_id,NEW.ho_so_quy_trinh_id,NEW.luot_song_song_id,NEW.canh_id,NEW.ten,NEW.created_at) IS DISTINCT FROM
   (OLD.id,OLD.company_id,OLD.ho_so_quy_trinh_id,OLD.luot_song_song_id,OLD.canh_id,OLD.ten,OLD.created_at) OR OLD.da_den_luc IS NOT NULL) THEN RAISE EXCEPTION 'Nhánh đã đến điểm hợp hoặc thay đổi định danh'; END IF;
 IF NEW.da_den_luc IS NOT NULL AND EXISTS(SELECT 1 FROM quy_trinh.buoc_xu_ly_quy_trinh WHERE nhanh_song_song_id=NEW.id AND trang_thai IN ('PENDING','BLOCKED')) THEN RAISE EXCEPTION 'Nhánh còn bước đang xử lý'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER nhanh_song_song_bat_bien BEFORE INSERT OR UPDATE OR DELETE ON quy_trinh.nhanh_song_song FOR EACH ROW EXECUTE FUNCTION quy_trinh.bao_ve_nhanh_song_song();

COMMIT;
