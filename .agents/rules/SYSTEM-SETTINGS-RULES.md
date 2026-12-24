# Quy tắc cài đặt hệ thống

Phạm vi, DB và nghiệm thu tại [plan cài đặt](../../docs/plans/SYSTEM-SETTINGS-CHECKLIST.md). Nghiệp vụ AI tại [rule AI](AI-ASSISTANT-RULES.md); phân quyền tại [rule vai trò](ROLE-MANAGEMENT-RULES.md).

- `/system` là tổng quan phân hệ quản trị; hợp quyền các mục con, thống kê chỉ theo từng quyền và cùng công ty. Bấm tên nhóm mở tổng quan, hover mở tác vụ. Không tạo quyền SYSTEM tổng hoặc trả số liệu của mảng chưa được cấp quyền. Chi tiết tại plan cài đặt.
- Tổng quan chia theo tác vụ: tài khoản và quyền truy cập, danh mục dùng chung, cấu hình hệ thống, theo dõi hoạt động. Ẩn vùng khi không có tác vụ được phép. Ô tìm tài khoản chuyển từ khóa sang danh sách hiện có. Liên kết xem quyền mở đúng tài khoản trong phạm vi quyền ROLES.
- Mục **Cài đặt thông báo** mở `/settings/deadlines` với quyền riêng `CONTRACT MANAGE_DEADLINES`. Thẻ Hợp đồng cho chỉnh số ngày từng bước, xem thử và lưu theo [quy tắc PC01](CONTRACT-MANAGEMENT-RULES.md#luồng-pc01). Menu AI mở `/settings/ai`. Đường dẫn cũ `/settings` ưu tiên AI nếu được phép, tiếp đến Thông báo. Thống kê nhật ký 7 ngày mở danh sách cùng kỳ, vào từ menu Nhật ký xem mọi thời điểm.
- Menu/trang đầu hiện theo hợp quyền của mục con. Mỗi page/action kiểm tra phiên và quyền hiện tại, cùng công ty; layout hoặc ẩn menu không thay guard của entry point.
- `/settings/ai` mở theo hợp quyền `AI MANAGE_CONNECTIONS`, `AI MANAGE_LIMITS`, `AI VIEW_USAGE`; mỗi vùng/action kiểm tra quyền riêng; không suy từ tên ADMIN, quản lý tài khoản, tài sản/vị trí hoặc quyền dùng chat.
- Cấp/thu hồi quyền tại `/roles`, không tạo ma trận hoặc nút tự cấp quyền trong khu cài đặt. Chỉ đưa quyền có guard/chức năng thực tế vào catalog.
- Khi cấu hình từ chat, dùng cùng biểu mẫu kết nối và tác vụ trên trang quản trị. Khóa chỉ nhập trực tiếp trong trường bảo mật và chuyển tới action kho khóa. Thẻ chat có thể điền sẵn kết nối và model theo yêu cầu của người quản trị.
- Cấu hình dùng chung thuộc công ty; cá nhân hóa thuộc profile. Không trả khóa đã lưu/tham chiếu kho bí mật về giao diện hoặc sao chép cấu hình AI vào bảng khác.
- Thay đổi giữ quy tắc phiên bản/audit của phân hệ sở hữu; lỗi giữ bản nhập, lưu thành công cập nhật trạng thái và xóa khóa vừa nhập khỏi form.
