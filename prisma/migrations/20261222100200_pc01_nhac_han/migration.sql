BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE hop_dong.han_xu_ly_hop_dong
  ADD COLUMN nhac_luc TIMESTAMPTZ(3),
  ADD CONSTRAINT hd_han_moc_nhac CHECK (nhac_luc > bat_dau_luc AND nhac_luc < den_han_luc);

-- Các lượt đã được tính hạn và còn mở giữ nguyên hạn, chỉ bổ sung mốc nhắc sớm.
-- Lùi tối đa ba ngày vì Chủ nhật và có thể cả thứ Bảy không tính ở giờ này.
WITH dang_mo AS (
  SELECT id, so_ngay, thu_bay_ca_ngay, den_han_luc AT TIME ZONE 'Asia/Ho_Chi_Minh' AS han
  FROM hop_dong.han_xu_ly_hop_dong WHERE ket_thuc_luc IS NULL
), moc AS (
  SELECT id, (CASE WHEN so_ngay = 1 THEN han::date + TIME '07:30'
    ELSE (SELECT MAX(han - k * INTERVAL '1 day') FROM generate_series(1,3) k
      WHERE EXTRACT(ISODOW FROM han::date - k) <=
        CASE WHEN thu_bay_ca_ngay OR date_trunc('minute', han)::time BETWEEN TIME '07:30' AND TIME '11:30'
          THEN 6 ELSE 5 END)
    END) AT TIME ZONE 'Asia/Ho_Chi_Minh' AS nhac
  FROM dang_mo
)
UPDATE hop_dong.han_xu_ly_hop_dong h SET nhac_luc = m.nhac
FROM moc m WHERE h.id = m.id AND m.nhac > h.bat_dau_luc AND m.nhac < h.den_han_luc;

CREATE UNIQUE INDEX hd_han_cong_ty_key ON hop_dong.han_xu_ly_hop_dong(id, company_id);
CREATE INDEX hd_han_nhac_som_idx ON hop_dong.han_xu_ly_hop_dong(nhac_luc) WHERE ket_thuc_luc IS NULL;
CREATE INDEX hd_han_qua_han_idx ON hop_dong.han_xu_ly_hop_dong(den_han_luc) WHERE ket_thuc_luc IS NULL;

-- Tin giao việc có thể bị thay thế. Dấu đã gửi phải còn khi người nhận đọc, chuyển hoặc trả lại lượt.
CREATE TABLE hop_dong.lan_nhac_hop_dong (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL,
  han_xu_ly_id INTEGER NOT NULL,
  tai_khoan_nhan_id INTEGER NOT NULL,
  loai_nhac VARCHAR(16) NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT hd_nhac_loai CHECK (loai_nhac IN ('TRUOC_HAN', 'QUA_HAN')),
  CONSTRAINT hd_nhac_han_fk FOREIGN KEY (han_xu_ly_id, company_id)
    REFERENCES hop_dong.han_xu_ly_hop_dong(id, company_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT hd_nhac_tai_khoan_fk FOREIGN KEY (tai_khoan_nhan_id, company_id)
    REFERENCES chung.tai_khoan(id, company_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX hd_nhac_mot_lan ON hop_dong.lan_nhac_hop_dong(company_id, han_xu_ly_id, tai_khoan_nhan_id, loai_nhac);

COMMIT;
