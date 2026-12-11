BEGIN;
ALTER TABLE ke_toan.de_nghi_ke_toan
  ALTER COLUMN sop_id DROP NOT NULL,
  ADD COLUMN do_uu_tien varchar(16) NOT NULL DEFAULT 'THONG_THUONG'
    CHECK (do_uu_tien IN ('THONG_THUONG','GAP','KHAN_CAP'));

-- Validate selected versions as before; a payment request may also have no SOP.
DROP TRIGGER dntt_sop_hien_hanh ON ke_toan.de_nghi_ke_toan;
CREATE TRIGGER dntt_sop_hien_hanh BEFORE INSERT OR UPDATE OF sop_id, company_id
  ON ke_toan.de_nghi_ke_toan FOR EACH ROW WHEN (NEW.sop_id IS NOT NULL)
  EXECUTE FUNCTION ke_toan.kiem_tra_sop_de_nghi();

-- Use the actual approval in the final submission round for historical undated requests.
UPDATE ke_toan.de_nghi_ke_toan r
SET han_thanh_toan = (a.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + 7
FROM ke_toan.luot_duyet_de_nghi a
WHERE r.trang_thai = 'DA_DUYET' AND r.han_thanh_toan IS NULL
  AND a.de_nghi_id = r.id AND a.company_id = r.company_id AND a.lan_trinh = r.lan_trinh
  AND a.buoc = 'GIAM_DOC' AND a.quyet_dinh = 'APPROVE';
COMMIT;
