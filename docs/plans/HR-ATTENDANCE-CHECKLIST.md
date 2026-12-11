# Kế hoạch ngày công và đơn xin nghỉ

Cập nhật: **09/12/2026**. **Đã ghi nhận yêu cầu; chưa duyệt thiết kế chi tiết, chưa triển khai.** Đây là phần mở rộng của Nhân sự. Lưu kế hoạch không đồng nghĩa được phép thay đổi chức năng, DB hoặc quyền.

Rule: [Ngày công và xin nghỉ](../../.agents/rules/HR-ATTENDANCE-RULES.md) · Nền hồ sơ: [Plan HR](HR-CHECKLIST.md).

Mục lục: [A. Đặc tả yêu cầu](#a-đặc-tả-yêu-cầu) · [B. Thiết kế kỹ thuật](#b-thiết-kế-kỹ-thuật).

## A. Đặc tả yêu cầu

### A.1. Nhu cầu đã ghi nhận

Tái sử dụng danh sách nhân sự hiện có để quản lý ngày công từng người. Nhân viên viết đơn xin nghỉ có ngày nghỉ và lý do; hệ thống tự ghi nhận ngày nghỉ và xác định trừ ngày công theo quy tắc tương ứng. Người phụ trách chỉ yêu cầu lưu kế hoạch ở giai đoạn này.

| Người dùng dự kiến | Tác vụ |
| --- | --- |
| Nhân viên | Xem công cá nhân, lập/gửi và theo dõi đơn nghỉ theo ngày hoặc khoảng ngày |
| Người duyệt | Xem thời gian, loại nghỉ, lý do và tác động dự kiến; duyệt, từ chối hoặc yêu cầu bổ sung |
| HCNS/người quản lý công | Xem bảng công theo tháng, phòng và người; đối chiếu nguồn từng ngày, điều chỉnh và chốt kỳ |

Đây là vai trò dự kiến, chưa chốt người hoặc số cấp duyệt. Quản lý tập trung nằm trong phân hệ Nhân sự; quyền tự gửi/xem cá nhân không mặc nhiên cấp quyền xem HR toàn công ty.

### A.2. Phương án MVP đề xuất

- **Bảng công tháng:** mỗi người một hàng, mỗi ngày một ô; phân biệt công đã xác nhận, ngày nghỉ và chưa có dữ liệu; mở ô xem đơn hoặc căn cứ điều chỉnh.
- **Đơn nghỉ:** chọn từ ngày–đến ngày, loại nghỉ, lý do; cả ngày/nửa ngày là phương án đề xuất. Hiện số ngày và công dự kiến bị trừ trước khi gửi.
- **Loại nghỉ chuẩn hóa:** dùng bảng quy tắc để xác định tác động công; giữ lý do diễn giải riêng. Có thể phân biệt nhóm hưởng lương, không hưởng lương và chế độ khác sau khi HCNS xác nhận. Chưa tự gán hệ số theo tên gọi hoặc văn bản lý do.
- **Ghi nhận tự động:** khi gửi, lưu thời gian đang xin nghỉ; đề xuất chỉ cập nhật công chính thức sau duyệt. Từ chối không trừ công; sửa/hủy đơn đã duyệt cần thẩm quyền và điều chỉnh đúng phần đã ghi nhận.

Luồng đề xuất: **Chọn ngày + loại nghỉ + lý do → xem tác động dự kiến → gửi → duyệt → cập nhật công → đối chiếu và chốt kỳ.**

Phân biệt **ngày thực tế làm việc**, **ngày được tính công** và **số ngày phép đã dùng**. Một loại nghỉ có thể ảnh hưởng các số khác nhau; không mặc định mọi ngày nghỉ đều giảm công hưởng lương hoặc trừ phép năm. Bảng lương, tích lũy phép và kết nối máy chấm công chưa thuộc phạm vi đã thống nhất.

| Điểm cần chốt | Nội dung |
| --- | --- |
| Nguồn công | Nhập công, máy chấm công hay lịch chuẩn trừ ngoại lệ? Khi chưa chốt, không coi người không có đơn nghỉ là đã đi làm |
| Lịch và quy đổi | Ngày làm việc, ca, cuối tuần/ngày lễ, giờ mỗi công và nửa ngày; không mặc định tháng nào cũng 26 công |
| Chính sách nghỉ | Loại nào giảm công, vẫn tính công, trừ phép năm; chế độ khác theo chính sách và quy định áp dụng được xác minh |
| Duyệt đơn | Cấp duyệt, người phụ trách, chứng từ cần thiết và thời điểm ghi nhận công. Người lập đến lượt xử lý theo [quy ước phân quyền](../../.agents/rules/ROLE-MANAGEMENT-RULES.md) |
| Ngoại lệ | Nghỉ hồi tố, đơn qua nhiều tháng, sửa/hủy, thiếu phép, đổi lịch sau duyệt và điều chỉnh kỳ đã chốt |

### A.3. Tham chiếu và đề xuất AI

- **SGDERP:** dùng lại hồ sơ, quan hệ quản lý trực tiếp, phân quyền/audit, [Quy trình](WORKFLOW-CHECKLIST.md) và [chuông theo tài khoản](../../.agents/rules/PROFILE-DASHBOARD-RULES.md#thông-báo-theo-tài-khoản-cho-mọi-phân-hệ). Quy trình chưa tự tạo dữ liệu ngày công; nếu dùng lại cần thiết kế điểm nối sau khi chốt thẩm quyền.
- **Tham khảo sản phẩm:** [Odoo — Time off types](https://www.odoo.com/documentation/19.0/applications/hr/time_off/time_off_types.html) tổ chức đơn theo loại nghỉ, đơn vị thời gian và cách duyệt; [Time off entries](https://www.odoo.com/documentation/19.0/applications/services/timesheets/time_off.html) mô tả tạo dòng timesheet sau duyệt. Đây là hành vi/cấu hình sản phẩm, không phải pháp luật hay quy chế Sao Đỏ. Không lấy quy tắc tích lũy phép của Odoo làm công thức tính công hưởng lương.
- **Lựa chọn đề xuất:** loại nghỉ → quy tắc tính giúp kết quả nhất quán và truy nguyên được; đánh đổi là phải xác nhận danh mục ban đầu. Cập nhật công sau duyệt giúp tách đơn đang xin với nghỉ đã chấp thuận, nhưng cần theo dõi đơn chờ trong kỳ. Những lựa chọn này chưa được chốt.
- **AI tùy chọn, không chặn MVP:** nhân viên mô tả ngày/lý do, AI hỏi lại chỗ chưa rõ và điền nháp đơn để kiểm tra trước gửi. Chat/kết nối đã có; cần bổ sung công cụ nghỉ, danh mục và quyền. AI chỉ đọc lịch/loại nghỉ và dữ liệu cá nhân liên quan trong phạm vi cho phép, trả nháp; ứng dụng tính công bằng quy tắc. AI không tự duyệt hay quyết định trừ công. Tuân thủ [rule AI](../../.agents/rules/AI-ASSISTANT-RULES.md#quyền-dữ-liệu-và-vận-hành), gồm giới hạn dữ liệu được gửi ra dịch vụ.

### A.4. Tiêu chí nghiệm thu dự kiến

| Mã | Kết quả cần xác minh khi triển khai |
| --- | --- |
| NC-01 | Xem công theo người/tháng/ngày, tách chưa xác nhận với 0 công |
| NC-02 | Ngày/thời lượng nghỉ và tác động dự kiến đúng lịch, loại nghỉ; xử lý cả/nửa ngày, lễ/cuối tuần và qua tháng |
| NC-03 | Đơn đủ điều kiện có hiệu lực cập nhật đúng công; gửi/duyệt lặp hoặc nguồn chấm công đã ghi vắng không trừ hai lần |
| NC-04 | Đơn trùng, từ chối, hủy/sửa và đổi quy tắc xử lý đúng; kỳ chốt không bị sửa âm thầm |
| NC-05 | Phân quyền cá nhân/phòng/công ty và thông báo đúng người; không lộ lý do riêng tư trên chuông hoặc lịch chung |

## B. Thiết kế kỹ thuật

### B.1. Hiện trạng và mức thiết kế

Đã rà rule HR, plan, mã nguồn/schema: chưa tìm thấy chức năng nghiệp vụ ngày công/đơn nghỉ. Các đề cập “Đơn từ + Chấm công → Ngày công” tại [lộ trình số hóa](DIGITAL-TRANSFORMATION-CHECKLIST.md) là định hướng; mẫu “Đơn xin nghỉ” trong thư viện hay workflow không chứng minh đã có tính công tự động.

Chưa chốt bảng/cột, route/action, mã quyền hoặc mô hình duyệt. Các mục dưới là ràng buộc cần xử lý trong thiết kế tiếp theo, chưa đủ để tự triển khai. Sơ đồ DB sẽ bổ sung sau khi chốt nguồn công và duyệt; lượt này không tạo quan hệ dữ liệu mới.

### B.2. Thiết kế DB cần giữ

- Dùng `nhan_su` hiện có làm chủ thể đơn/công; nhiều tài khoản cùng người không tạo nhiều bảng công. Tài khoản lưu vết người thao tác.
- Giữ căn cứ từng ngày: lịch làm việc/nguồn công, đơn nghỉ, quy tắc và kết quả; không chỉ lưu tổng tháng hoặc văn bản lý do. Chưa chốt bảng mới hoặc cách lưu snapshot/phiên bản.
- Ngày nghiệp vụ theo lịch Việt Nam; thời gian tính công dựa vào phần lịch làm việc bị ảnh hưởng, không lấy tổng ngày lịch làm số công. Không dùng liên kết vị trí/3D để suy ra hiện diện.
- Đối chiếu nghỉ với nguồn công cùng ngày; chống trừ chồng đơn hoặc nguồn chấm công đã ghi vắng. Đơn qua tháng phân bổ đúng kỳ. Đổi lịch/quy tắc không âm thầm sửa kỳ chốt; điều chỉnh giữ nguồn và lịch sử.
- Thiết kế transaction, khóa, kiểm tra phiên bản và chống lặp cho duyệt/hủy/ghi công/audit. Thất bại phải rollback; không để công hoặc thông báo thành công một phần. Bảo toàn hồ sơ, cùng công ty và lịch sử khi nhân sự chuyển phòng/nghỉ việc.

### B.3. Quyền, trạng thái, thông báo và tệp

Đề xuất tách tự gửi/xem cá nhân, duyệt đúng đơn được giao, quản lý công trong phạm vi, cấu hình loại nghỉ và chốt kỳ. Chưa chốt mã quyền, không tự cấp thêm; chức danh, giới tính hoặc HR MANAGE không tự cấp quyền duyệt mọi đơn. Có thể tham chiếu quản lý trực tiếp hiện có sau khi chốt thẩm quyền.

Trạng thái dự kiến: nháp → chờ duyệt → đã duyệt / từ chối / rút đơn; sửa/hủy sau duyệt cần quy tắc riêng. Tái sử dụng workflow nếu đáp ứng luồng đã chốt, tránh hai nguồn trạng thái duyệt.

| Sự kiện | Người nhận chuông dự kiến | Nguồn mở |
| --- | --- | --- |
| Gửi đơn/đến lượt duyệt | Tài khoản đủ quyền của người được giao duyệt | Đơn cần xử lý |
| Bổ sung/duyệt/từ chối | Tài khoản của người xin nghỉ theo chính sách tài khoản được chốt | Đơn và kết quả |
| Hủy/điều chỉnh ảnh hưởng công | Nhân sự liên quan và người quản lý công được cấp quyền | Đơn và công thay đổi |

Thông báo chỉ sau ghi thành công, chống lặp theo sự kiện/tài khoản, kiểm tra quyền khi mở nguồn; không đưa lý do y tế/riêng tư lên chuông. Không có gửi email/Zalo trong phạm vi này. Chứng từ đính kèm chưa chốt; nếu cần phải thiết kế tải lên/xem/tải xuống riêng tư và thẩm quyền chia sẻ, không dùng tệp công khai.

### B.4. Checklist thực hiện

- [x] Ghi nhận yêu cầu 09/12/2026, rà hiện trạng, tham khảo nguồn chính thức và lưu kế hoạch riêng trong Nhân sự.
- [x] Rà tính nhất quán plan/rule và ranh giới đề xuất; 10 liên kết/anchor cục bộ, bố cục A/B và đăng ký trong router/plan HR/mục lục hợp lệ. Kiểm tra diff đạt; chỉ thay tài liệu, không chạy kiểm thử ứng dụng.
- [ ] Chốt các điểm mở tại A.2, xác minh chính sách/quy định áp dụng rồi hoàn thiện A/B, sơ đồ DB và rule theo quyết định được duyệt.
- [ ] Sau yêu cầu triển khai: thiết kế DB/quyền, sao lưu, thử migration không mất dữ liệu và phục hồi trên DB tạm.
- [ ] Kiểm tra NC-01/02: ngày công, đơn nghỉ, nguồn còn thiếu, cả/nửa ngày, lịch đặc biệt/qua tháng; desktop/mobile.
- [ ] Kiểm tra NC-03/04: đồng thời/lặp, đơn chồng, công đã ghi vắng, sửa/hủy, thay quy tắc, khóa kỳ và rollback.
- [ ] Kiểm tra NC-05: giới hạn dữ liệu, thu hồi quyền, thẩm quyền tự duyệt, nhiều tài khoản cùng người, chuông và nguồn riêng tư.
- [ ] Chọn pilot, đối chiếu bảng công thực tế và nghiệm thu trước mở rộng AI/bảng lương.

Kết quả lượt này chỉ là tài liệu kế hoạch; chưa có triển khai, migration hoặc kiểm thử chức năng ngày công.
