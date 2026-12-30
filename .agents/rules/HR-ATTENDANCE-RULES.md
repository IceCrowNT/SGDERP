# Quản lý nghỉ phép và kế hoạch ngày công

**Trang Quản lý nghỉ phép** tại `/hr/leave` trong Nhân sự. Xem [kế hoạch quản lý phép năm](../../docs/plans/HR-ATTENDANCE-CHECKLIST.md#phep-nam).

- Quyền riêng **Quản lý nghỉ phép** cho phép xem, sửa từng ô đầu vào và tải Excel của công ty. Kiểm tra cùng quyền trên menu, trang, thao tác lưu và đường tải báo cáo. Chỉ sửa `ngay_vao_lam` trên hồ sơ gốc, không mở thêm quyền quản lý nhân sự.
- Hiển thị người đang làm việc. Thiếu ngày vào làm thì cảnh báo, cho phép bổ sung tại dòng. Tính phép năm dự kiến theo ngày vào làm. **Đã dùng** cộng toàn bộ ngày nghỉ đã ghi nhận trong kỳ, kể cả phần vượt phép.
- Khi nghi ngày và tháng vào làm bị đảo giữa các nguồn, ưu tiên tệp chấm công hiện tại theo [đối chiếu HCNS](../../docs/plans/HR-ATTENDANCE-CHECKLIST.md#doi-chieu-hcns). Đọc giá trị ngày Excel, hiển thị dd/mm/yyyy. Không tự đảo ngày tháng, ghép người chỉ theo tên hoặc thay ngày bằng dữ liệu từ bản hồ sơ cũ.
- **Dùng hết phép năm trước.** Còn lại tối thiểu bằng 0. Chỉ phần vượt phép năm tính là **Không lương**. Hai cột này chỉ đọc, tính theo từng người từ đầu năm đến hết tháng báo cáo hoặc cả năm trên trang. Nếu chưa biết quỹ phép hoặc chưa có số liệu nghỉ thì để trống cả hai. Phân biệt số 0 đã ghi nhận với ô chưa có dữ liệu.
- Lưu thay đổi có kiểm tra phiên bản và nhật ký. Không phát thông báo cho thao tác sửa sổ hoặc xuất Excel.

## Giai đoạn đơn xin nghỉ và ngày công chưa triển khai

- Giữ nhập tay song song với đơn đã duyệt đủ các bước. Mỗi tháng cộng phần nhập tay với phần từ đơn hoàn thành đúng một lần, tách nguồn để khi sửa tay không ghi đè phần từ đơn. Chấm công và tính lương thuộc giai đoạn sau.
- [Căn cứ tính phép](../../docs/plans/HR-ATTENDANCE-CHECKLIST.md#can-cu-phep), yêu cầu điền ngày vào làm, cách hiển thị số dư, phân bổ qua kỳ và [mẫu tổng hợp](../../docs/plans/HR-ATTENDANCE-CHECKLIST.md#excel-thang) đang được đề xuất. Không coi số trong tệp mẫu là quyết định chính sách hoặc lệnh nhập dữ liệu.
- Tái sử dụng hồ sơ người thật theo [rule HR](HR-RULES.md). Nghỉ theo đơn không phải nghỉ việc `LEFT`, không dùng luồng khóa tài khoản do thôi việc để xử lý nghỉ phép.
- Với danh mục dự kiến, cả **Nghỉ tự do không lương** và **Nghỉ phép năm** đều dùng hết quỹ phép trước. Không cộng riêng lần nữa theo tên hình thức. Theo dõi riêng **Nghỉ thai sản** và **Nghỉ hưởng lương**. Lý do là văn bản tự do.
- Người lập nhập số ngày nghỉ theo bước 0,5 ngày công, ví dụ 0,5, 1, 1,5 hoặc 2 ngày. Giữ số ngày đề nghị độc lập với độ dài khoảng ngày trên lịch để HCNS đối chiếu.
- **Đơn của nhân viên** đi từ người lập → Trưởng phòng duyệt → nhân viên HCNS có quyền kiểm tra ngày nghỉ → Trưởng phòng HCNS duyệt → Phó Tổng giám đốc có quyền duyệt cuối → hoàn thành.
- **Đơn của trưởng phòng** đi từ trưởng phòng lập đơn → nhân viên HCNS có quyền kiểm tra ngày nghỉ → Trưởng phòng HCNS duyệt → Tổng giám đốc duyệt cuối → hoàn thành. Nhánh này bắt đầu xử lý tại HCNS, không qua lượt duyệt của trưởng phòng đơn vị lập hoặc Phó Tổng giám đốc.
- **Từ chối ở bất kỳ lượt kiểm tra hoặc duyệt nào của cả hai luồng đều trả đơn về người lập.** Đơn chờ người lập xử lý, chưa hoàn thành và chưa ghi nhận nghỉ. Chỉ khi đúng cấp cuối của luồng duyệt thì đơn mới hoàn thành.
- Giữ quy tắc [xử lý đúng lượt kể cả khi người lập kiêm nhiệm](ROLE-MANAGEMENT-RULES.md). Cách xác định phòng cấp trên, xử lý lượt có nhiều tài khoản, số dư, lịch làm việc và tác động công của từng hình thức còn chờ xác nhận.
- Khi chốt nghiệp vụ, cập nhật quyết định tại đây và thiết kế/tiến độ tại plan. Duyệt, thông báo và AI dùng nguồn được plan liên kết; không tự cấp quyền hoặc suy kết quả trừ công từ văn bản tự do.
