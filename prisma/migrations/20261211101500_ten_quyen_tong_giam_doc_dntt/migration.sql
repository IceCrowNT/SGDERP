UPDATE phan_quyen.quyen
SET ten_quyen = 'Duyệt ĐNTT · Tổng Giám Đốc', updated_at = CURRENT_TIMESTAMP
WHERE phan_he = 'PAYMENT_DIRECTOR' AND hanh_dong = 'MANAGE'
  AND ten_quyen = 'Duyệt ĐNTT · Giám đốc';
