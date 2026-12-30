BEGIN;

-- CreateTable
CREATE TABLE "chung"."phep_nam_nhan_su" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "nam" INTEGER NOT NULL,
    "theo_thang" JSONB NOT NULL DEFAULT '{}',
    "khong_luong" DECIMAL(4,1),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "phep_nam_nhan_su_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "phep_nam_nhan_su_employee_id_company_id_idx" ON "chung"."phep_nam_nhan_su"("employee_id", "company_id");

-- CreateIndex
CREATE UNIQUE INDEX "phep_nam_nhan_su_company_id_nam_employee_id_key" ON "chung"."phep_nam_nhan_su"("company_id", "nam", "employee_id");

-- AddForeignKey
ALTER TABLE "chung"."phep_nam_nhan_su" ADD CONSTRAINT "phep_nam_nhan_su_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "chung"."phep_nam_nhan_su" ADD CONSTRAINT "phep_nam_nhan_su_employee_id_company_id_fkey" FOREIGN KEY ("employee_id", "company_id") REFERENCES "chung"."nhan_su"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE chung.phep_nam_nhan_su
  ADD CONSTRAINT phep_nam_theo_thang_check CHECK (jsonb_typeof(theo_thang) = 'object'),
  ADD CONSTRAINT phep_nam_khong_luong_check CHECK (khong_luong BETWEEN 0 AND 366 AND mod(khong_luong, 0.5) = 0);

INSERT INTO phan_quyen.quyen (phan_he, hanh_dong, ten_quyen, pham_vi, updated_at)
VALUES ('HR_LEAVE', 'MANAGE', 'Quản lý nghỉ phép', 'ALL', now())
ON CONFLICT (phan_he, hanh_dong) DO NOTHING;

COMMIT;
