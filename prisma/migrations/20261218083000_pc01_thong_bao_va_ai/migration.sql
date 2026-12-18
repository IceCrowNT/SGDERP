BEGIN;
SET LOCAL lock_timeout = '10s';

-- Giữ các mã tác vụ, quy tắc hạn mức và lịch sử gọi AI đang có.
ALTER TABLE ai.cau_hinh_tac_vu_ai ADD COLUMN huong_dan VARCHAR(1500),
    DROP CONSTRAINT cau_hinh_tac_vu_ai_job_check;
ALTER TABLE ai.nhat_ky_goi_ai DROP CONSTRAINT nhat_ky_goi_ai_values_check;
ALTER TABLE ai.cau_hinh_tac_vu_ai ADD CONSTRAINT cau_hinh_tac_vu_ai_job_check CHECK (ma_tac_vu IN ('GENERAL','LOOKUP','DRAFT','CONTRACT_EXTRACT','CONTRACT_COMPARE'));
ALTER TABLE ai.nhat_ky_goi_ai ADD CONSTRAINT nhat_ky_goi_ai_values_check CHECK (
 buoc >= 0 AND phien_ban_khoa >= 1 AND du_phong >= 0 AND chi_phi_uoc_tinh >= 0
 AND token_dau_vao >= 0 AND token_dau_ra >= 0 AND token_cache >= 0 AND token_cache <= token_dau_vao
 AND ma_tac_vu IN ('GENERAL','LOOKUP','DRAFT','CONTRACT_EXTRACT','CONTRACT_COMPARE')
 AND trang_thai IN ('DANG_GOI','HOAN_TAT','LOI','CHUA_RO','CHUA_GIA','DOI_SOAT')
 AND (trang_thai <> 'HOAN_TAT' OR (token_dau_vao IS NOT NULL AND token_cache IS NOT NULL AND token_dau_ra IS NOT NULL AND chi_phi_uoc_tinh IS NOT NULL AND du_phong = 0 AND hoan_tat_at IS NOT NULL))
 AND (trang_thai <> 'DOI_SOAT' OR (chi_phi_uoc_tinh IS NOT NULL AND du_phong = 0 AND hoan_tat_at IS NOT NULL))
);
-- Mỗi tài khoản nhận tối đa một thông báo hiện hành cho một hồ sơ.
ALTER TYPE cong_viec."LoaiThongBaoCongViec" ADD VALUE 'HOP_DONG';
ALTER TABLE cong_viec.thong_bao_cong_viec ADD COLUMN hop_dong_id INTEGER,
    ADD CONSTRAINT hd_thong_bao_fk FOREIGN KEY (hop_dong_id, company_id)
      REFERENCES hop_dong.hop_dong(id, company_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE UNIQUE INDEX hd_thong_bao_nguoi_nhan
    ON cong_viec.thong_bao_cong_viec(hop_dong_id, tai_khoan_nhan_id);
ALTER TABLE cong_viec.thong_bao_cong_viec DROP CONSTRAINT notification_event_source_check,
  ADD CONSTRAINT notification_event_source_check CHECK (
    num_nonnulls(cong_viec_id,ho_so_quy_trinh_id,muc_ke_hoach_id,ke_hoach_nam_id,de_nghi_ke_toan_id,hop_dong_id) = 1
    AND (cong_viec_id IS NOT NULL) = (version_su_kien IS NOT NULL)
    AND (ho_so_quy_trinh_id IS NOT NULL) = (lich_su_quy_trinh_id IS NOT NULL)
    AND ((muc_ke_hoach_id IS NOT NULL OR ke_hoach_nam_id IS NOT NULL) = (lich_su_ke_hoach_id IS NOT NULL))
    AND CASE
      WHEN hop_dong_id IS NOT NULL THEN loai::text = 'HOP_DONG'
      WHEN de_nghi_ke_toan_id IS NOT NULL THEN loai::text = 'DE_NGHI_THANH_TOAN'
      WHEN muc_ke_hoach_id IS NOT NULL THEN loai::text IN ('KE_HOACH_GIAO_VIEC','KE_HOACH_CHO_PHAN_CONG','KE_HOACH_HOAN_THANH','KE_HOACH_MO_LAI')
      WHEN ke_hoach_nam_id IS NOT NULL THEN loai::text IN ('KE_HOACH_TRINH_DUYET','KE_HOACH_TRA_LAI','KE_HOACH_DA_DUYET')
      WHEN ho_so_quy_trinh_id IS NOT NULL THEN loai::text IN ('BUOC_QUY_TRINH','KET_QUA_QUY_TRINH','QUY_TRINH_TAM_DUNG')
      ELSE loai::text IN ('YEU_CAU_MOI','CAP_NHAT','CAN_NGHIEM_THU','CAN_BO_SUNG','HOAN_THANH','DA_HUY')
    END
  );

COMMIT;
