-- Hồ sơ cũ để trống, chỉ cập nhật khi có thông tin được xác nhận.
ALTER TABLE "chung"."nhan_su" ADD COLUMN "gioi_tinh" VARCHAR(3);

ALTER TABLE "chung"."nhan_su"
ADD CONSTRAINT "nhan_su_gioi_tinh_check" CHECK ("gioi_tinh" IN ('NAM', 'NU'));
