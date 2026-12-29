# Ngày công và đơn xin nghỉ — phạm vi kế hoạch

**Đã ghi nhận luồng đơn xin nghỉ phép ngày 29/12/2026, đang đề xuất thiết kế, chưa triển khai.** Xem [kế hoạch ngày công và đơn xin nghỉ](../../docs/plans/HR-ATTENDANCE-CHECKLIST.md).

- Phần mở rộng thuộc Nhân sự: quản lý công từng người; nhân viên viết đơn có ngày/lý do, hệ thống ghi nhận nghỉ và tác động công theo quy tắc được chốt.
- Tái sử dụng hồ sơ người thật theo [rule HR](HR-RULES.md). Nghỉ theo đơn không phải nghỉ việc `LEFT`, không dùng luồng khóa tài khoản do thôi việc để xử lý nghỉ phép.
- Luồng được yêu cầu đi từ người lập đến trưởng phòng, nhân viên HCNS có quyền kiểm tra ngày nghỉ, Trưởng phòng HCNS và Phó Tổng giám đốc có quyền duyệt cuối. Sau quyết định duyệt cuối, đơn hoàn thành. Nhân viên HCNS làm bước kiểm tra, ba cấp còn lại duyệt.
- Giữ quy tắc [xử lý đúng lượt kể cả khi người lập kiêm nhiệm](ROLE-MANAGEMENT-RULES.md). Cách xác định phòng cấp trên, xử lý lượt có nhiều tài khoản, số dư, lịch làm việc, loại nghỉ và tác động công đang ở mức đề xuất.
- Khi chốt nghiệp vụ, cập nhật quyết định tại đây và thiết kế/tiến độ tại plan. Duyệt, thông báo và AI dùng nguồn được plan liên kết; không tự cấp quyền hoặc suy kết quả trừ công từ văn bản tự do.
