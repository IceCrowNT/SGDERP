# Hồ sơ đề nghị kế toán

## Phạm vi đã chốt cho bản đầu

- Danh mục tại `/accounting/sops` dùng quyền `ACCOUNTING_SOP VIEW/MANAGE` theo công ty. Người có quyền quản lý mở mẫu để chỉnh trực tiếp. Khi bấm **Lưu**, hệ thống phát hành ngay bản mới hoặc bản có nội dung thay đổi, giữ lịch sử và cập nhật chuỗi liên kết đang dùng. Người có quyền xem chỉ tra cứu và tải mẫu. Trong danh mục SOP hiện tại, các bước kiểm tra, duyệt và xác nhận tiền là thông tin phân công tham khảo. Việc thực thi trên hồ sơ Kế toán thuộc các mốc sau. [Các trường, phân loại và liên kết](../../docs/plans/ACCOUNTING-REQUESTS-CHECKLIST.md#kt-sop)
- Nút **Mẫu Omega** ở danh mục và nút tải trong phần **Hạch toán** của từng SOP dùng chung bộ bốn file Excel trống của công ty. Người quản lý có thể chọn một trong bốn mẫu ở trường File import Omega hoặc bỏ gắn mẫu. Nút tải tại SOP lấy đúng mẫu đang chọn. Người có quyền xem SOP được tải.
- Kế toán là phân hệ độc lập. Người dùng lập **Đề nghị thanh toán**, **Đề nghị tạm ứng** hoặc **Đề nghị hoàn ứng** ngay tại Kế toán. Mỗi đề nghị là hồ sơ gốc, có mã, người lập, trạng thái, tệp chứng từ và lịch sử xử lý riêng. Quyền xem, gửi, trả bổ sung, duyệt và xác nhận thu/chi được kiểm tra theo hồ sơ và quyền Kế toán.
- Trang **Tài chính** dùng chung cho nhân viên và kế toán. Khi mở **Hồ sơ đề nghị**, danh sách cá nhân chỉ hiển thị hồ sơ của chính người đang đăng nhập, kể cả với tài khoản kế toán. Mỗi ĐNTT, ĐNTƯ và ĐNHƯ hiển thị một dòng riêng. Việc được giao xử lý hồ sơ của người khác có phạm vi riêng.
- Hàng đợi **Chờ tôi xử lý** lọc theo cấp duyệt hiện tại. Với hồ sơ cũ đã gửi trực tiếp, `ACCOUNTING_REQUEST VIEW` cho phép tiếp nhận và đọc các chứng từ cùng công ty.
- Đầu phiếu hiển thị người lập và phòng. Mặc định thụ hưởng là người lập, hình thức là tiền mặt. Người lập nhập số tiền chính, ERP hiển thị bằng chữ. Đề xuất đã duyệt là liên kết tùy chọn trong quyền xem. Nội dung và bảng kê có thể lấy từ AI đọc chứng từ rồi chỉnh lại. Khi gửi, máy chủ kiểm tra bản nháp đúng phiên bản, số tiền dương và bằng tổng các dòng có diễn giải. Người lập xác nhận ở bản xem trước.
- Thứ tự xử lý ĐNTT là **Người đề nghị → Trưởng phòng ban → Kế toán → Kế toán trưởng → Giám đốc**. Trưởng phòng lấy theo phòng người lập. Ba cấp tài chính được cấp quyền riêng tại Vai trò. Người đang xử lý duyệt hoặc trả lại kèm lý do. Gửi lại bắt đầu lượt mới trên cùng mã phiếu.
- Danh mục SOP của Kế toán liệt kê biểu mẫu và chứng từ của từng nghiệp vụ. Trên mẫu tạm ứng, người quản lý có thể gắn mẫu hoàn ứng. Trên mẫu hoàn ứng, người quản lý có thể gắn riêng mẫu thu hồi hoặc chi bổ sung, cả hai hoặc để trống. Mọi mẫu đều có thể lưu và phát hành trước khi gắn liên kết. Khi chọn, mẫu đích phải đúng loại, cùng công ty và đang phát hành.
- Đề nghị hoàn ứng phải chỉ rõ khoản tạm ứng gốc. Khi tra công nợ của một nhân viên, kế toán xem được từng khoản ứng, các hồ sơ hoàn ứng liên quan và số dư còn lại của khoản đó.
- Người lập và các cấp duyệt xem phiếu ở đầu trang, sau đó cuộn qua các chứng từ theo thứ tự đính kèm. Trong lúc xử lý chỉ xem hồ sơ. Khi Giám đốc duyệt xong, mọi người đang có quyền đọc hồ sơ được in một bộ PDF gồm phiếu và các chứng từ.
- Mẫu Word ĐNTT đặt QR của mã đề nghị ở chân trái mỗi trang. Cuối phiếu có năm ô ký ngang theo thứ tự xử lý. Mỗi ô hiển thị QR nhân sự, họ tên và ngày ký sau khi người phụ trách xác nhận. Ô chưa ký để trống. Phiếu in ghi nội dung thanh toán, số tiền đề nghị và chứng từ kèm theo. Luồng xét duyệt nội bộ đã chốt được mô tả trong [plan phiếu ĐNTT](../../docs/plans/ACCOUNTING-REQUESTS-CHECKLIST.md#phieu-dntt).
- Việc xét duyệt hồ sơ và việc xác nhận đã thu hoặc chi tiền có căn cứ riêng. Thiết kế mốc ghi nhận, xử lý chênh lệch và các điểm cần Kế toán xác nhận nằm trong [plan hồ sơ đề nghị kế toán](../../docs/plans/ACCOUNTING-REQUESTS-CHECKLIST.md).

Thông báo trên chuông chung mở thẳng đề nghị trong Kế toán. [Quy tắc thông báo theo tài khoản](PROFILE-DASHBOARD-RULES.md#thông-báo-theo-tài-khoản-cho-mọi-phân-hệ)

## Phạm vi các đợt sau

Ngân sách phòng ban, luồng duyệt động theo ngưỡng tiền, nhắc hạn và khóa ứng mới, số hóa hóa đơn bằng OCR được xem xét sau bản đầu.
