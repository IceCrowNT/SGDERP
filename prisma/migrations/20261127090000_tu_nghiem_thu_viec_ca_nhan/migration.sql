BEGIN;
ALTER TABLE cong_viec.cong_viec_ho_tro
  DROP CONSTRAINT cv_nghiem_thu,
  ADD CONSTRAINT cv_nghiem_thu CHECK (
    (che_do_nghiem_thu = 'KHONG_CAN') = (nguoi_nghiem_thu_id IS NULL)
    AND (NOT nghiem_thu_bat_buoc OR che_do_nghiem_thu <> 'KHONG_CAN')
    AND (che_do_nghiem_thu <> 'NGUOI_YEU_CAU' OR nguoi_nghiem_thu_id = nguoi_yeu_cau_id)
    AND (nguoi_thuc_hien_id IS NULL OR nguoi_nghiem_thu_id IS DISTINCT FROM nguoi_thuc_hien_id
         OR (che_do_nghiem_thu = 'NGUOI_YEU_CAU' AND loai_dich_nhan = 'CA_NHAN'
             AND nguoi_duoc_yeu_cau_id IS NOT DISTINCT FROM nguoi_yeu_cau_id))
  );
COMMIT;
