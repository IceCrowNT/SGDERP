# Khách hàng, Tài chính và Dự án

Cập nhật ngày 11/12/2026. Bản xem thử dùng [quy chuẩn giao diện](../../.agents/rules/FRONTEND-RULES.md) và [điều hướng chung](INFORMATION-ARCHITECTURE-CHECKLIST.md).

[A. Đặc tả yêu cầu](#a-đặc-tả-yêu-cầu) · [B. Thiết kế kỹ thuật](#b-thiết-kế-kỹ-thuật)

## A. Đặc tả yêu cầu

| Phân hệ và trạng thái trên menu | Các thẻ chức năng trong trang tổng quan |
| --- | --- |
| Khách hàng · tạm ẩn | Danh sách khách hàng, Cơ hội kinh doanh |
| Tài chính | Hồ sơ đề nghị (ĐNTT cá nhân), Quản lý SOP (theo quyền), Nhà cung cấp |
| Dự án · tạm ẩn | Thông tin dự án, Nhật ký hiện trường tại Nam Đình Vũ |

- A1. Menu chính hiển thị Tài chính. Tài khoản đã đăng nhập và hoàn tất đổi mật khẩu bắt buộc vẫn có thể mở các bản mẫu Khách hàng và Dự án qua đường dẫn cũ. Nhân sự tiếp tục dùng trang và quyền hiện có.
- A2. Khách hàng và Dự án có danh sách minh họa và tìm theo mục. Tài chính có ô tìm chức năng, thẻ Hồ sơ đề nghị mở dữ liệu thật của người dùng. Tại Tài chính, người có quyền xem hoặc quản lý SOP thấy thêm thẻ **Quản lý SOP** mở danh mục nghiệp vụ tại `/accounting/sops`. Khi vào trực tiếp một danh sách mẫu, trang hiển thị nhãn “Dữ liệu minh họa”.
- A3. Bốn danh sách của Khách hàng và Dự án dùng ví dụ cố định. Trước khi đưa hồ sơ thật vào, cần chốt phạm vi xem, thao tác và nguồn dữ liệu riêng của từng phân hệ.
- A4. Tổng quan Khách hàng và Dự án có hai thẻ “Cần theo dõi” đếm từ dữ liệu mẫu. Bấm thẻ để xem danh sách tương ứng theo trạng thái, chọn “Xem tất cả” để bỏ lọc.

## B. Thiết kế kỹ thuật

Menu và route dùng danh mục ở `src/lib/demo-modules.ts`. Trang `/demo/[...path]` đối chiếu đường dẫn với danh mục, kiểm tra phiên ERP, hiển thị tổng quan hoặc bảng. Kết quả tìm kiếm liên kết tới dòng trong bảng.

### Thiết kế DB cần giữ

Hồ sơ đề nghị là chức năng thật của [phân hệ Tài chính](ACCOUNTING-REQUESTS-CHECKLIST.md), truy cập qua `/accounting/requests`. Liên kết cũ `/demo/ke-toan/ho-so` chuyển đến danh sách cá nhân. Các danh sách còn lại chỉ đọc các dòng minh họa trong `src/app/(dashboard)/demo/samples.ts`. Dùng lại kiểm tra phiên, không có bảng nghiệp vụ, quyền mới, mutation, thông báo hay tệp tải lên.

- [x] A1–A3. Cờ `showInMenu` trong danh mục điều khiển hiển thị ở cả menu máy tính và điện thoại. Hai bản mẫu giữ URL cũ để tiếp tục thử nghiệm. Nhóm Tài chính mở tại `/demo/ke-toan`. Các quyền nghiệp vụ thật vẫn do từng phân hệ hiện có kiểm tra.
- [x] Kiểm tra Chrome ở bản minh họa ban đầu: menu thu gọn mở cả ba tổng quan, sáu danh sách hoạt động sau tải lại, tìm “tam ung” trên khung 390 px mở và đánh dấu đúng hồ sơ. Khách chưa đăng nhập được chuyển tới đăng nhập. Chín kiểm thử điều hướng đạt.
- [x] A4. Trước khi thay thẻ ĐNTT, đã kiểm tra cả sáu thẻ trên Chrome, gồm Kế toán ở chiều rộng 390 px. Bấm thẻ mở đúng danh sách và số dòng khớp với số trên thẻ. Tải lại giữ bộ lọc, chọn “Xem tất cả” mở đủ các dòng mẫu.
- [x] Đã kiểm tra thứ tự thẻ trên tổng quan Tài chính ở 390 px và 1440 px. **Hồ sơ đề nghị** luôn đứng đầu. Với quyền Xem hoặc Quản lý SOP, thẻ **Quản lý SOP** đứng thứ hai và mở `/accounting/sops`. **Nhà cung cấp** đứng cuối ở cả ba trường hợp quyền.
- [x] Mục Nhà cung cấp mở danh mục Tài chính tại `/accounting/suppliers`. Đường dẫn minh họa cũ chuyển sang danh mục thật.
- [ ] Trước khi mở lại Khách hàng và Dự án, xác định hồ sơ dùng chung, phòng tham gia và quyền xem hoặc cập nhật của từng vai trò.
