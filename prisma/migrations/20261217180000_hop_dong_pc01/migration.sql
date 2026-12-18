BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE SCHEMA IF NOT EXISTS "hop_dong";

CREATE TABLE "hop_dong"."hop_dong" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "ma" VARCHAR(40) NOT NULL DEFAULT '',
    "ma_yeu_cau" UUID NOT NULL,
    "so_hop_dong" VARCHAR(100),
    "ten" VARCHAR(255) NOT NULL,
    "loai_hop_dong" VARCHAR(100),
    "ten_doi_tac" VARCHAR(255),
    "ma_so_thue_doi_tac" VARCHAR(50),
    "gia_tri" DECIMAL(20,2),
    "tien_te" CHAR(3),
    "department_id" INTEGER NOT NULL,
    "tai_khoan_lap_id" INTEGER NOT NULL,
    "nhan_su_lap_id" INTEGER NOT NULL,
    "trang_thai" VARCHAR(32) NOT NULL DEFAULT 'NHAP',
    "dot_xu_ly" INTEGER NOT NULL DEFAULT 0,
    "so_phien_ban_hien_tai" INTEGER NOT NULL DEFAULT 0,
    "phien_ban_ghi" INTEGER NOT NULL DEFAULT 1,
    "tep_lam_viec_id" INTEGER,
    "phien_ban_chot_muc_1_id" INTEGER,
    "ngay_ky" DATE,
    "ngay_hieu_luc" DATE,
    "ngay_het_han" DATE,
    "noi_luu_ban_giay" VARCHAR(500),
    "tep_luu_tru_id" INTEGER,
    "hoan_thanh_luc" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "hop_dong_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "hop_dong"."tep_hop_dong" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "hop_dong_id" INTEGER NOT NULL,
    "phien_ban_id" INTEGER,
    "phien_ban_da_duyet_id" INTEGER,
    "loai_tep" VARCHAR(32) NOT NULL,
    "khoa_luu_tru" UUID NOT NULL,
    "ten_tep_goc" VARCHAR(255) NOT NULL,
    "loai_mime" VARCHAR(120) NOT NULL,
    "kich_thuoc" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "tai_khoan_tao_id" INTEGER NOT NULL,
    "ma_yeu_cau" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tep_hop_dong_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "hop_dong"."phien_ban_hop_dong" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "hop_dong_id" INTEGER NOT NULL,
    "so_phien_ban" INTEGER NOT NULL,
    "tep_nguon_id" INTEGER NOT NULL,
    "tep_pdf_id" INTEGER NOT NULL,
    "thong_tin_chot" JSONB NOT NULL,
    "tom_tat_thay_doi" TEXT,
    "tai_khoan_chot_id" INTEGER NOT NULL,
    "nhan_su_chot_id" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "phien_ban_hop_dong_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "hop_dong"."luot_xu_ly_hop_dong" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "hop_dong_id" INTEGER NOT NULL,
    "phien_ban_id" INTEGER NOT NULL,
    "dot_xu_ly" INTEGER NOT NULL,
    "buoc" VARCHAR(32) NOT NULL,
    "vai_tro" VARCHAR(32) NOT NULL,
    "tai_khoan_giao_id" INTEGER,
    "tai_khoan_nhan_id" INTEGER NOT NULL,
    "nhan_su_nhan_id" INTEGER NOT NULL,
    "trang_thai" VARCHAR(24) NOT NULL,
    "quyet_dinh" VARCHAR(32),
    "pham_vi_tham_dinh_lai" VARCHAR(16),
    "ly_do" TEXT,
    "tai_khoan_thuc_hien_id" INTEGER,
    "nhan_su_thuc_hien_id" INTEGER,
    "ket_thuc_luc" TIMESTAMPTZ(3),
    "ma_yeu_cau" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "luot_xu_ly_hop_dong_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "hop_dong"."y_kien_hop_dong" (
    "id" SERIAL NOT NULL,
    "company_id" INTEGER NOT NULL,
    "hop_dong_id" INTEGER NOT NULL,
    "phien_ban_id" INTEGER NOT NULL,
    "tep_id" INTEGER,
    "luot_xu_ly_id" INTEGER,
    "parent_id" INTEGER,
    "tai_khoan_tao_id" INTEGER NOT NULL,
    "nhan_su_tao_id" INTEGER NOT NULL,
    "noi_dung" TEXT NOT NULL,
    "vi_tri" JSONB,
    "trang_thai" VARCHAR(20) NOT NULL DEFAULT 'MO',
    "tai_khoan_xac_nhan_id" INTEGER,
    "xac_nhan_luc" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "y_kien_hop_dong_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "hd_nguoi_lap" ON "hop_dong"."hop_dong"("company_id", "tai_khoan_lap_id", "nhan_su_lap_id", "updated_at", "id");
CREATE INDEX "hd_so_hop_dong" ON "hop_dong"."hop_dong"("company_id", "updated_at", "id");
CREATE INDEX "hd_trang_thai" ON "hop_dong"."hop_dong"("company_id", "trang_thai", "updated_at", "id");
CREATE INDEX "hd_ngay_lap" ON "hop_dong"."hop_dong"("company_id", "created_at", "id");
CREATE UNIQUE INDEX "hop_dong_id_company_id_key" ON "hop_dong"."hop_dong"("id", "company_id");
CREATE UNIQUE INDEX "hop_dong_company_id_ma_key" ON "hop_dong"."hop_dong"("company_id", "ma");
CREATE UNIQUE INDEX "hd_tao_mot_lan" ON "hop_dong"."hop_dong"("company_id", "tai_khoan_lap_id", "ma_yeu_cau");
CREATE UNIQUE INDEX "tep_hop_dong_khoa_luu_tru_key" ON "hop_dong"."tep_hop_dong"("khoa_luu_tru");
CREATE INDEX "tep_hop_dong_hop_dong_id_phien_ban_id_idx" ON "hop_dong"."tep_hop_dong"("hop_dong_id", "phien_ban_id");
CREATE INDEX "tep_hop_dong_hop_dong_id_phien_ban_da_duyet_id_idx" ON "hop_dong"."tep_hop_dong"("hop_dong_id", "phien_ban_da_duyet_id");
CREATE UNIQUE INDEX "tep_hop_dong_id_hop_dong_id_company_id_key" ON "hop_dong"."tep_hop_dong"("id", "hop_dong_id", "company_id");
CREATE UNIQUE INDEX "tep_hop_dong_hop_dong_id_ma_yeu_cau_key" ON "hop_dong"."tep_hop_dong"("hop_dong_id", "ma_yeu_cau");
CREATE UNIQUE INDEX "phien_ban_hop_dong_id_hop_dong_id_company_id_key" ON "hop_dong"."phien_ban_hop_dong"("id", "hop_dong_id", "company_id");
CREATE UNIQUE INDEX "phien_ban_hop_dong_hop_dong_id_so_phien_ban_key" ON "hop_dong"."phien_ban_hop_dong"("hop_dong_id", "so_phien_ban");
CREATE INDEX "hd_luot_nguoi_nhan" ON "hop_dong"."luot_xu_ly_hop_dong"("company_id", "tai_khoan_nhan_id", "nhan_su_nhan_id", "hop_dong_id");
CREATE INDEX "hd_luot_cho_xu_ly" ON "hop_dong"."luot_xu_ly_hop_dong"("company_id", "tai_khoan_nhan_id", "nhan_su_nhan_id", "trang_thai", "created_at");
CREATE INDEX "hd_luot_lich_su" ON "hop_dong"."luot_xu_ly_hop_dong"("hop_dong_id", "dot_xu_ly", "phien_ban_id", "created_at");
CREATE UNIQUE INDEX "luot_xu_ly_hop_dong_id_hop_dong_id_company_id_key" ON "hop_dong"."luot_xu_ly_hop_dong"("id", "hop_dong_id", "company_id");
CREATE UNIQUE INDEX "hd_luot_ban" ON "hop_dong"."luot_xu_ly_hop_dong"("id", "phien_ban_id", "hop_dong_id", "company_id");
CREATE UNIQUE INDEX "hd_luot_mot_lan" ON "hop_dong"."luot_xu_ly_hop_dong"("company_id", "tai_khoan_thuc_hien_id", "ma_yeu_cau");
CREATE INDEX "y_kien_hop_dong_hop_dong_id_phien_ban_id_idx" ON "hop_dong"."y_kien_hop_dong"("hop_dong_id", "phien_ban_id");
CREATE INDEX "y_kien_hop_dong_parent_id_idx" ON "hop_dong"."y_kien_hop_dong"("parent_id");
CREATE UNIQUE INDEX "y_kien_hop_dong_id_hop_dong_id_company_id_key" ON "hop_dong"."y_kien_hop_dong"("id", "hop_dong_id", "company_id");
ALTER TABLE "hop_dong"."hop_dong" ADD CONSTRAINT "hd_cong_ty_fk" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."hop_dong" ADD CONSTRAINT "hd_phong_ban_fk" FOREIGN KEY ("department_id", "company_id") REFERENCES "chung"."phong_ban"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."hop_dong" ADD CONSTRAINT "hd_tai_khoan_lap_fk" FOREIGN KEY ("tai_khoan_lap_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."hop_dong" ADD CONSTRAINT "hd_nhan_su_lap_fk" FOREIGN KEY ("nhan_su_lap_id", "company_id") REFERENCES "chung"."nhan_su"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."hop_dong" ADD CONSTRAINT "hd_tep_lam_viec_fk" FOREIGN KEY ("tep_lam_viec_id", "id", "company_id") REFERENCES "hop_dong"."tep_hop_dong"("id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."hop_dong" ADD CONSTRAINT "hd_phien_ban_chot_muc_1_fk" FOREIGN KEY ("phien_ban_chot_muc_1_id", "id", "company_id") REFERENCES "hop_dong"."phien_ban_hop_dong"("id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."hop_dong" ADD CONSTRAINT "hd_tep_luu_tru_fk" FOREIGN KEY ("tep_luu_tru_id", "id", "company_id") REFERENCES "hop_dong"."tep_hop_dong"("id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."tep_hop_dong" ADD CONSTRAINT "hd_tep_cong_ty_fk" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."tep_hop_dong" ADD CONSTRAINT "hd_tep_hop_dong_fk" FOREIGN KEY ("hop_dong_id", "company_id") REFERENCES "hop_dong"."hop_dong"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."tep_hop_dong" ADD CONSTRAINT "hd_tep_phien_ban_fk" FOREIGN KEY ("phien_ban_id", "hop_dong_id", "company_id") REFERENCES "hop_dong"."phien_ban_hop_dong"("id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."tep_hop_dong" ADD CONSTRAINT "hd_tep_phien_ban_da_duyet_fk" FOREIGN KEY ("phien_ban_da_duyet_id", "hop_dong_id", "company_id") REFERENCES "hop_dong"."phien_ban_hop_dong"("id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."tep_hop_dong" ADD CONSTRAINT "hd_tep_tai_khoan_tao_fk" FOREIGN KEY ("tai_khoan_tao_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."phien_ban_hop_dong" ADD CONSTRAINT "hd_ban_cong_ty_fk" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."phien_ban_hop_dong" ADD CONSTRAINT "hd_ban_hop_dong_fk" FOREIGN KEY ("hop_dong_id", "company_id") REFERENCES "hop_dong"."hop_dong"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."phien_ban_hop_dong" ADD CONSTRAINT "hd_ban_tep_nguon_fk" FOREIGN KEY ("tep_nguon_id", "hop_dong_id", "company_id") REFERENCES "hop_dong"."tep_hop_dong"("id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."phien_ban_hop_dong" ADD CONSTRAINT "hd_ban_tep_pdf_fk" FOREIGN KEY ("tep_pdf_id", "hop_dong_id", "company_id") REFERENCES "hop_dong"."tep_hop_dong"("id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."phien_ban_hop_dong" ADD CONSTRAINT "hd_ban_tai_khoan_chot_fk" FOREIGN KEY ("tai_khoan_chot_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."phien_ban_hop_dong" ADD CONSTRAINT "hd_ban_nhan_su_chot_fk" FOREIGN KEY ("nhan_su_chot_id", "company_id") REFERENCES "chung"."nhan_su"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."luot_xu_ly_hop_dong" ADD CONSTRAINT "hd_luot_cong_ty_fk" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."luot_xu_ly_hop_dong" ADD CONSTRAINT "hd_luot_hop_dong_fk" FOREIGN KEY ("hop_dong_id", "company_id") REFERENCES "hop_dong"."hop_dong"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."luot_xu_ly_hop_dong" ADD CONSTRAINT "hd_luot_phien_ban_fk" FOREIGN KEY ("phien_ban_id", "hop_dong_id", "company_id") REFERENCES "hop_dong"."phien_ban_hop_dong"("id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."luot_xu_ly_hop_dong" ADD CONSTRAINT "hd_luot_tai_khoan_giao_fk" FOREIGN KEY ("tai_khoan_giao_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."luot_xu_ly_hop_dong" ADD CONSTRAINT "hd_luot_tai_khoan_nhan_fk" FOREIGN KEY ("tai_khoan_nhan_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."luot_xu_ly_hop_dong" ADD CONSTRAINT "hd_luot_nhan_su_nhan_fk" FOREIGN KEY ("nhan_su_nhan_id", "company_id") REFERENCES "chung"."nhan_su"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."luot_xu_ly_hop_dong" ADD CONSTRAINT "hd_luot_tai_khoan_thuc_hien_fk" FOREIGN KEY ("tai_khoan_thuc_hien_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."luot_xu_ly_hop_dong" ADD CONSTRAINT "hd_luot_nhan_su_thuc_hien_fk" FOREIGN KEY ("nhan_su_thuc_hien_id", "company_id") REFERENCES "chung"."nhan_su"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."y_kien_hop_dong" ADD CONSTRAINT "hd_yk_cong_ty_fk" FOREIGN KEY ("company_id") REFERENCES "chung"."cong_ty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."y_kien_hop_dong" ADD CONSTRAINT "hd_yk_hop_dong_fk" FOREIGN KEY ("hop_dong_id", "company_id") REFERENCES "hop_dong"."hop_dong"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."y_kien_hop_dong" ADD CONSTRAINT "hd_yk_phien_ban_fk" FOREIGN KEY ("phien_ban_id", "hop_dong_id", "company_id") REFERENCES "hop_dong"."phien_ban_hop_dong"("id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."y_kien_hop_dong" ADD CONSTRAINT "hd_yk_tep_fk" FOREIGN KEY ("tep_id", "hop_dong_id", "company_id") REFERENCES "hop_dong"."tep_hop_dong"("id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."y_kien_hop_dong" ADD CONSTRAINT "hd_yk_luot_xu_ly_fk" FOREIGN KEY ("luot_xu_ly_id", "phien_ban_id", "hop_dong_id", "company_id") REFERENCES "hop_dong"."luot_xu_ly_hop_dong"("id", "phien_ban_id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."y_kien_hop_dong" ADD CONSTRAINT "hd_yk_y_kien_goc_fk" FOREIGN KEY ("parent_id", "hop_dong_id", "company_id") REFERENCES "hop_dong"."y_kien_hop_dong"("id", "hop_dong_id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."y_kien_hop_dong" ADD CONSTRAINT "hd_yk_tai_khoan_tao_fk" FOREIGN KEY ("tai_khoan_tao_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."y_kien_hop_dong" ADD CONSTRAINT "hd_yk_nhan_su_tao_fk" FOREIGN KEY ("nhan_su_tao_id", "company_id") REFERENCES "chung"."nhan_su"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "hop_dong"."y_kien_hop_dong" ADD CONSTRAINT "hd_yk_tai_khoan_xac_nhan_fk" FOREIGN KEY ("tai_khoan_xac_nhan_id", "company_id") REFERENCES "chung"."tai_khoan"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Bản nháp được lập trước khi có tệp hoặc phiên bản. PostgreSQL đã cấp ID
-- từ sequence của hồ sơ trước khi gọi trigger, kể cả khi nhiều người lập cùng lúc.
CREATE FUNCTION hop_dong.cap_ma_ho_so() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    NEW.ma := 'HD-' || NEW.id;
    RETURN NEW;
END;
$$;

CREATE TRIGGER hd_cap_ma BEFORE INSERT ON hop_dong.hop_dong
    FOR EACH ROW WHEN (NEW.ma = '') EXECUTE FUNCTION hop_dong.cap_ma_ho_so();

ALTER TABLE hop_dong.hop_dong
    ADD CONSTRAINT hd_ten_ma CHECK (btrim(ten) <> '' AND btrim(ma) <> ''),
    ADD CONSTRAINT hd_trang_thai_hop_le CHECK (trang_thai IN (
        'NHAP', 'CHO_TRUONG_BO_PHAN', 'CHO_TRUONG_PHONG', 'BO_SUNG',
        'THAM_DINH_PHAP_CHE', 'KE_TOAN_TRUONG', 'TRUONG_PHONG_KE_TOAN',
        'THUONG_THAO', 'THAM_DINH_LAI', 'DUYET_DONG_THOI', 'CHO_KY_NHAY',
        'CHO_BAN_QUET', 'CHO_LUU_TRU', 'CHO_XAC_NHAN_LAI', 'HOAN_THANH', 'DA_HUY'
    )),
    ADD CONSTRAINT hd_bo_dem CHECK (dot_xu_ly >= 0 AND so_phien_ban_hien_tai >= 0 AND phien_ban_ghi > 0),
    ADD CONSTRAINT hd_hieu_luc CHECK (ngay_het_han >= ngay_hieu_luc),
    ADD CONSTRAINT hd_gia_tri CHECK (
        (tien_te IS NULL OR tien_te ~ '^[A-Z]{3}$')
        AND (gia_tri IS NULL OR (
            tien_te IS NOT NULL AND gia_tri <> 'NaN'::numeric
            AND (tien_te <> 'VND' OR gia_tri = trunc(gia_tri))
        ))
    ),
    ADD CONSTRAINT hd_luu_chinh_thuc CHECK (
        (trang_thai = 'HOAN_THANH') = (tep_luu_tru_id IS NOT NULL)
        AND (trang_thai = 'HOAN_THANH') = (hoan_thanh_luc IS NOT NULL)
    );

ALTER TABLE hop_dong.tep_hop_dong
    ADD CONSTRAINT hd_tep_noi_dung CHECK (
        kich_thuoc > 0 AND sha256 ~ '^[a-fA-F0-9]{64}$'
        AND btrim(ten_tep_goc) <> '' AND btrim(loai_mime) <> ''
    ),
    ADD CONSTRAINT hd_tep_lien_ket CHECK (
        (loai_tep IN ('NGUON', 'LAM_VIEC', 'PDF_TRINH') AND phien_ban_id IS NULL AND phien_ban_da_duyet_id IS NULL)
        OR (loai_tep IN ('PHU_LUC', 'CHUNG_TU') AND phien_ban_id IS NOT NULL AND phien_ban_da_duyet_id IS NULL)
        OR (loai_tep IN ('KY_NHAY', 'BAN_KY', 'BAO_CAO_DOI_CHIEU') AND phien_ban_id IS NULL AND phien_ban_da_duyet_id IS NOT NULL)
    );

ALTER TABLE hop_dong.phien_ban_hop_dong
    ADD CONSTRAINT hd_ban_thong_tin CHECK (so_phien_ban > 0 AND jsonb_typeof(thong_tin_chot) = 'object');

-- Nhiều người có thể cùng nhận một lượt chung. Khi giao đích danh hoặc
-- kết luận, bên ghi khóa hồ sơ và đóng các lượt còn lại trong cùng giao dịch.
CREATE UNIQUE INDEX hd_luot_ung_vien ON hop_dong.luot_xu_ly_hop_dong
    (company_id, hop_dong_id, dot_xu_ly, phien_ban_id, buoc, vai_tro, tai_khoan_nhan_id, nhan_su_nhan_id)
    WHERE trang_thai = 'CHO_NHOM';
CREATE UNIQUE INDEX hd_luot_dich_danh ON hop_dong.luot_xu_ly_hop_dong
    (company_id, hop_dong_id, dot_xu_ly, phien_ban_id, buoc, vai_tro)
    WHERE trang_thai = 'CHO_XU_LY';
CREATE UNIQUE INDEX hd_luot_ket_luan ON hop_dong.luot_xu_ly_hop_dong
    (company_id, hop_dong_id, dot_xu_ly, phien_ban_id, buoc, vai_tro)
    WHERE trang_thai = 'DA_XU_LY';

ALTER TABLE hop_dong.luot_xu_ly_hop_dong
    ADD CONSTRAINT hd_luot_dot CHECK (dot_xu_ly > 0 AND btrim(buoc) <> '' AND btrim(vai_tro) <> ''),
    ADD CONSTRAINT hd_luot_tham_dinh_lai CHECK (pham_vi_tham_dinh_lai IN ('PHAP_CHE', 'KE_TOAN', 'CA_HAI')),
    ADD CONSTRAINT hd_luot_nguoi_quyet_dinh CHECK (
        (tai_khoan_thuc_hien_id IS NULL) = (nhan_su_thuc_hien_id IS NULL)
        AND (tai_khoan_thuc_hien_id IS NULL) = (ma_yeu_cau IS NULL)
    ),
    ADD CONSTRAINT hd_luot_trang_thai CHECK (
        (trang_thai IN ('CHO_XU_LY', 'CHO_NHOM') AND ket_thuc_luc IS NULL
            AND tai_khoan_thuc_hien_id IS NULL AND quyet_dinh IS NULL)
        OR (trang_thai IN ('DA_XU_LY', 'DA_CHUYEN_GIAO') AND ket_thuc_luc IS NOT NULL
            AND tai_khoan_thuc_hien_id IS NOT NULL AND quyet_dinh IS NOT NULL AND btrim(quyet_dinh) <> '')
        OR (trang_thai = 'DONG_NHOM' AND ket_thuc_luc IS NOT NULL
            AND tai_khoan_thuc_hien_id IS NULL AND quyet_dinh IS NULL AND ly_do IS NOT NULL AND btrim(ly_do) <> '')
        OR (trang_thai = 'DA_HUY' AND ket_thuc_luc IS NOT NULL)
    );

ALTER TABLE hop_dong.y_kien_hop_dong
    ADD CONSTRAINT hd_yk_noi_dung CHECK (btrim(noi_dung) <> '' AND parent_id IS DISTINCT FROM id),
    ADD CONSTRAINT hd_yk_vi_tri CHECK (vi_tri IS NULL OR (tep_id IS NOT NULL AND jsonb_typeof(vi_tri) = 'object')),
    ADD CONSTRAINT hd_yk_trang_thai CHECK (
        (trang_thai = 'MO' AND parent_id IS NULL AND tai_khoan_xac_nhan_id IS NULL AND xac_nhan_luc IS NULL)
        OR (trang_thai = 'DA_XU_LY' AND parent_id IS NULL AND tai_khoan_xac_nhan_id IS NOT NULL AND xac_nhan_luc IS NOT NULL)
        OR (trang_thai = 'PHAN_HOI' AND parent_id IS NOT NULL AND tai_khoan_xac_nhan_id IS NULL AND xac_nhan_luc IS NULL)
    );

-- Các FK bảo đảm cùng công ty. Cặp tài khoản và nhân sự là dữ liệu lịch sử
-- nên chỉ đối chiếu khi gán, không buộc tài khoản phải giữ nguyên chủ về sau.
CREATE FUNCTION hop_dong.kiem_tra_chu_tai_khoan() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    tai_khoan int := (to_jsonb(NEW) ->> TG_ARGV[0])::int;
    nhan_su int := (to_jsonb(NEW) ->> TG_ARGV[1])::int;
BEGIN
    IF tai_khoan IS NULL AND nhan_su IS NULL THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' AND (to_jsonb(OLD) ->> TG_ARGV[0])::int = tai_khoan
        AND (to_jsonb(OLD) ->> TG_ARGV[1])::int = nhan_su AND OLD.company_id = NEW.company_id THEN
        RETURN NEW;
    END IF;
    PERFORM 1 FROM chung.tai_khoan t
        WHERE t.company_id = NEW.company_id AND t.id = tai_khoan AND t.employee_id = nhan_su
        FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tài khoản và nhân sự không khớp khi ghi hồ sơ hợp đồng.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER hd_nguoi_lap_khop BEFORE INSERT OR UPDATE OF tai_khoan_lap_id, nhan_su_lap_id, company_id
    ON hop_dong.hop_dong FOR EACH ROW EXECUTE FUNCTION hop_dong.kiem_tra_chu_tai_khoan('tai_khoan_lap_id', 'nhan_su_lap_id');
CREATE TRIGGER hd_nguoi_chot_khop BEFORE INSERT OR UPDATE OF tai_khoan_chot_id, nhan_su_chot_id, company_id
    ON hop_dong.phien_ban_hop_dong FOR EACH ROW EXECUTE FUNCTION hop_dong.kiem_tra_chu_tai_khoan('tai_khoan_chot_id', 'nhan_su_chot_id');
CREATE TRIGGER hd_nguoi_nhan_khop BEFORE INSERT OR UPDATE OF tai_khoan_nhan_id, nhan_su_nhan_id, company_id
    ON hop_dong.luot_xu_ly_hop_dong FOR EACH ROW EXECUTE FUNCTION hop_dong.kiem_tra_chu_tai_khoan('tai_khoan_nhan_id', 'nhan_su_nhan_id');
CREATE TRIGGER hd_nguoi_thuc_hien_khop BEFORE INSERT OR UPDATE OF tai_khoan_thuc_hien_id, nhan_su_thuc_hien_id, company_id
    ON hop_dong.luot_xu_ly_hop_dong FOR EACH ROW EXECUTE FUNCTION hop_dong.kiem_tra_chu_tai_khoan('tai_khoan_thuc_hien_id', 'nhan_su_thuc_hien_id');
CREATE TRIGGER hd_nguoi_viet_khop BEFORE INSERT OR UPDATE OF tai_khoan_tao_id, nhan_su_tao_id, company_id
    ON hop_dong.y_kien_hop_dong FOR EACH ROW EXECUTE FUNCTION hop_dong.kiem_tra_chu_tai_khoan('tai_khoan_tao_id', 'nhan_su_tao_id');

-- Phản hồi có thể sang phiên bản khác. Riêng vị trí đánh dấu phải thuộc
-- đúng PDF hoặc phụ lục của bản đang nhận xét. Giữ nguyên cha để tránh chu trình.
CREATE FUNCTION hop_dong.kiem_tra_y_kien() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
        RAISE EXCEPTION 'Không được chuyển phản hồi sang ý kiến khác.' USING ERRCODE = '23514';
    END IF;
    IF NEW.parent_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM hop_dong.y_kien_hop_dong y
        WHERE y.id = NEW.parent_id AND y.hop_dong_id = NEW.hop_dong_id AND y.company_id = NEW.company_id
    ) THEN
        RAISE EXCEPTION 'Phải có ý kiến trước khi trả lời.' USING ERRCODE = '23514';
    END IF;
    IF NEW.tep_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM hop_dong.phien_ban_hop_dong p
        WHERE p.id = NEW.phien_ban_id AND p.hop_dong_id = NEW.hop_dong_id AND p.company_id = NEW.company_id
            AND (p.tep_pdf_id = NEW.tep_id OR EXISTS (
                SELECT 1 FROM hop_dong.tep_hop_dong t
                WHERE t.id = NEW.tep_id AND t.phien_ban_id = p.id AND t.loai_tep = 'PHU_LUC'
            ))
    ) THEN
        RAISE EXCEPTION 'Tệp đánh dấu chưa thuộc phiên bản đang nhận xét.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER hd_lien_ket_y_kien BEFORE INSERT OR UPDATE OF parent_id, tep_id, phien_ban_id, hop_dong_id, company_id
    ON hop_dong.y_kien_hop_dong FOR EACH ROW EXECUTE FUNCTION hop_dong.kiem_tra_y_kien();

-- Chỉ thêm danh mục. Quản trị viên chủ động cấp từng quyền ở /roles.
INSERT INTO phan_quyen.quyen (phan_he, hanh_dong, ten_quyen, pham_vi, updated_at)
VALUES
    ('CONTRACT', 'CREATE', 'Lập hợp đồng', 'ALL', now()),
    ('CONTRACT', 'READ_ALL', 'Đọc toàn bộ hợp đồng', 'ALL', now()),
    ('CONTRACT', 'LEGAL_REVIEW', 'Thẩm định pháp chế', 'ALL', now()),
    ('CONTRACT', 'LEGAL_ASSIGN', 'Giao việc thẩm định', 'ALL', now()),
    ('CONTRACT', 'CHIEF_APPROVE', 'Duyệt hợp đồng · Kế toán trưởng', 'ALL', now()),
    ('CONTRACT', 'ACCOUNTING_APPROVE', 'Duyệt hợp đồng · Trưởng phòng Kế toán', 'ALL', now()),
    ('CONTRACT', 'UPLOAD_SCAN', 'Nhập bản quét hợp đồng', 'ALL', now()),
    ('CONTRACT', 'ARCHIVE', 'Quản lý lưu trữ hợp đồng', 'ALL', now())
ON CONFLICT (phan_he, hanh_dong) DO NOTHING;

COMMIT;
