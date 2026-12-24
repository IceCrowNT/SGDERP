-- JSONPath mặc định có thể tự mở mảng [1]. Mỗi khóa bước chỉ nhận một số.
ALTER TABLE hop_dong.cau_hinh_han_hop_dong
  ADD CONSTRAINT hd_han_kieu_so CHECK (
    NOT jsonb_path_exists(so_ngay_tung_buoc, 'strict $.* ? (@.type() != "number")')
  );
