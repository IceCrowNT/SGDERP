# Lộ trình triển khai Hợp đồng PC01

**Sao Đỏ Group · 17/12/2026** · [Kế hoạch chi tiết](plans/CONTRACT-MANAGEMENT-CHECKLIST.md) · [Quy tắc nghiệp vụ](../.agents/rules/CONTRACT-MANAGEMENT-RULES.md) · [Thiết kế dữ liệu](THIET-KE-HOP-DONG.md)

## Tổng quan lộ trình

| Giai đoạn | Nội dung | Trạng thái |
| --- | --- | --- |
| 0 | Thiết kế nghiệp vụ, dữ liệu, giao diện và kế hoạch | ✅ Đã có thiết kế |
| [1](#giai-doan-1) | Cơ sở dữ liệu, phân quyền và sổ hợp đồng | ✅ Đã triển khai trên ERP local |
| [2](#giai-doan-2) | Soạn thảo, AI đọc hợp đồng và duyệt nội bộ | ⬜ Chưa triển khai |
| [3](#giai-doan-3) | Thẩm định Pháp chế và Kế toán | ⬜ Chưa triển khai |
| [4](#giai-doan-4) | Thương thảo và phê duyệt đồng thời | ⬜ Chưa triển khai |
| [5](#giai-doan-5) | Ký nháy, QR và trình ký | ⬜ Chưa triển khai |
| [6](#giai-doan-6) | Số hóa, AI đối chiếu và lưu trữ | ⬜ Chưa triển khai |

Mỗi giai đoạn có một kết quả để kiểm tra trên ERP. Các tình huống nghiệm thu, ngoại lệ cần chốt và bằng chứng kiểm thử nằm trong [checklist PC01](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#tiến-độ-và-kiểm-chứng).

<a id="giai-doan-1"></a>

## Giai đoạn 1 — Xây dựng nền tảng

### 1.1. Cơ sở dữ liệu

- [x] Tạo nhóm dữ liệu `hop_dong` gồm năm bảng, 89 trường cho hồ sơ, tệp, phiên bản, lượt xử lý và ý kiến.
- [x] Liên kết đúng công ty, phòng ban, nhân sự và tài khoản. Kiểm tra khóa, chỉ mục và ràng buộc giữa các bảng.
- [x] Sao lưu, khôi phục thử, chạy migration trên bản sao và đối chiếu dữ liệu trước khi áp dụng.

### 1.2. Phân quyền

- [x] Bổ sung nhóm Hợp đồng tại Vai trò và phân quyền.
- [x] Cho phép cấp riêng quyền lập, đọc toàn bộ, thẩm định Pháp chế, giao việc thẩm định, duyệt Kế toán trưởng, duyệt Trưởng phòng Kế toán, nhập bản quét và lưu trữ.
- [x] Kiểm tra phạm vi từng hồ sơ theo người lập, người tham gia, người đang đến lượt và công ty hiện tại.

### 1.3. Sổ hợp đồng

- [x] Mở Hợp đồng từ menu, xem sổ, hồ sơ tôi lập và hồ sơ chờ tôi xử lý.
- [x] Tạo và sửa thông tin nháp. Hệ thống cấp mã hồ sơ tự động, chưa tạo phiên bản văn bản khi lưu nháp.
- [x] Tìm kiếm, lọc trạng thái, đối tác và thời gian. Mở chi tiết để xem tiến độ và lịch sử.

**Đã kiểm tra trên bản sao DB** — Hai nhân sự có phạm vi khác nhau nhìn thấy đúng danh sách, số lượng và chi tiết được phép xem.

[Xem sổ trên máy tính](../outputs/pc01-stage1/register-1280.png) · [Tạo nháp](../outputs/pc01-stage1/create.png) · [Xem hồ sơ trên điện thoại](../outputs/pc01-stage1/record-390.png)

**Dùng thử** — Vào [Vai trò và phân quyền](http://localhost:4000/roles) → Hợp đồng để cấp quyền cho vai trò phù hợp. Người có quyền **Lập hợp đồng**, đang làm việc và có phòng công tác có thể mở [Sổ hợp đồng](http://localhost:4000/contracts), tạo và sửa thông tin nháp. Không có quyền nào được gán tự động. Các quyền thẩm định và lưu trữ đã có trong ma trận. Thao tác tương ứng được triển khai từ giai đoạn 3 đến 6.

<a id="giai-doan-2"></a>

## Giai đoạn 2 — Soạn thảo và duyệt nội bộ

### 2.1. Cấu hình AI

- [ ] Bổ sung hai tác vụ đọc thông tin và đối chiếu bản ký trong Quản trị AI. Chọn kết nối, mô hình và hướng dẫn riêng.
- [ ] Xác định dữ liệu được xử lý nội bộ và phần được phép gửi sau khi ẩn danh. Thử trước với tài liệu giả.

### 2.2. Khởi tạo và quản lý văn bản

- [ ] Chọn mẫu từ Tài liệu hoặc tải Word/PDF. AI gợi ý trường có nguồn, người lập kiểm tra và sửa.
- [ ] Sửa Word bằng ONLYOFFICE, xem và thay PDF, lưu nháp và trình bản đầu.
- [ ] Đánh dấu, bình luận và trả lời theo đoạn. Giữ ý kiến đúng phiên bản khi thay đổi văn bản.

### 2.3. Duyệt nội bộ

- [ ] Duyệt qua Trưởng bộ phận nếu có, sau đó đến Trưởng phòng. Tự ghi nhận đúng cấp khi người lập phụ trách cấp đó.
- [ ] Trả bổ sung và trình lại từ đầu. Giải trình giữ số bản, trình nội dung đã sửa tạo bản mới.
- [ ] Hiển thị người đang xử lý, lịch sử và thông báo từ chuông chung.

**Lần dùng thử 1** — Nam trình V1, Huy đánh dấu điều khoản và trả lại. Nam sửa, trình V2 và mở lại được ý kiến trên V1.

<a id="giai-doan-3"></a>

## Giai đoạn 3 — Thẩm định và chốt mức 1

- [ ] Pháp chế nhận chung theo quyền. Người đủ điều kiện tự kết luận hoặc giao nhân viên thẩm định.
- [ ] Ghi nhận ý kiến và đúng người kết luận. Chuyển lần lượt đến Kế toán trưởng và Trưởng phòng Kế toán.
- [ ] Chốt mức 1 khi đủ các cấp trên cùng phiên bản và đợt. Trả bản chốt về người lập.

**Lần dùng thử 2** — Kiểm tra giao việc, quyền đọc sau bàn giao và lịch sử kết luận của từng bên.

<a id="giai-doan-4"></a>

## Giai đoạn 4 — Thương thảo và duyệt cuối

- [ ] Người lập thương thảo với đối tác. Khi có thay đổi, gửi lại Pháp chế, Kế toán hoặc cả hai. Chờ đủ kết quả rồi trở về thương thảo.
- [ ] Khi nội dung ổn định, mở cùng đợt cho Trưởng phòng người lập, người kết luận Pháp chế, Kế toán trưởng và Trưởng phòng Kế toán.
- [ ] Theo dõi từ 1/4 đến 4/4. Một yêu cầu sửa đưa hồ sơ về thương thảo. Đợt mới tính lại các phiếu.

**Lần dùng thử 3** — Thử trả sửa ở 3/4 và xác nhận chỉ chuyển ký khi đủ 4/4 trên cùng bản trong đợt mới.

<a id="giai-doan-5"></a>

## Giai đoạn 5 — Ký nháy và trình ký

- [ ] Người lập xác nhận ký nháy bằng QR nhân sự.
- [ ] Đặt QR hợp đồng ở góc trái dưới mỗi trang, kể cả phụ lục và tài liệu đính kèm.
- [ ] Xuất PDF để in trình Tổng Giám đốc. Bàn giao ngay bản số cho Văn thư.

**Lần dùng thử 4** — In thử cả bộ, quét QR, kiểm tra đúng hồ sơ và trạng thái chờ giấy.

<a id="giai-doan-6"></a>

## Giai đoạn 6 — Số hóa, đối chiếu và lưu trữ

- [ ] Văn thư hoặc Kế toán được phân công nhập bản quét. AI đối chiếu với bản số đã ký nháy theo từng trang.
- [ ] Hiển thị hai bản cạnh nhau, chỉ rõ điều khoản, số tiền, ngày tháng khác nhau, trang thiếu và vùng không đọc được.
- [ ] Khi phát hiện sai khác, gửi thông báo chỉ xem cho Pháp chế và hai cấp Kế toán. Các bên trao đổi trực tiếp với Văn thư.
- [ ] Văn thư quyết định lưu, chờ xác nhận lại hoặc hủy. Giữ hồ sơ, tệp, báo cáo và lịch sử cả khi hủy.

**Lần dùng thử 5** — Chạy trọn quy trình với cả bộ giấy khớp và bộ giấy có thay đổi. Kiểm tra kết quả lưu, hủy và tra cứu.

## Hướng mở rộng sau bản thử

| Hạng mục | Ưu tiên đề xuất |
| --- | --- |
| So sánh các bản thương thảo và tóm tắt thay đổi | Cao |
| AI hỗ trợ Pháp chế và Kế toán rà soát điều khoản theo quy định nội bộ | Cao |
| Hỗ trợ soạn hợp đồng, tóm tắt nghĩa vụ và thời hạn | Trung bình |
| Số hóa hàng loạt hợp đồng cũ đã ký | Trung bình |
