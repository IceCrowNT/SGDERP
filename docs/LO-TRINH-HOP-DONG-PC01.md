# Lộ trình triển khai Hợp đồng PC01

**Sao Đỏ Group · 20/12/2026** · [Kế hoạch chi tiết](plans/CONTRACT-MANAGEMENT-CHECKLIST.md) · [Quy tắc nghiệp vụ](../.agents/rules/CONTRACT-MANAGEMENT-RULES.md) · [Thiết kế dữ liệu](THIET-KE-HOP-DONG.md)

## Tổng quan lộ trình

| Giai đoạn | Nội dung | Trạng thái |
| --- | --- | --- |
| 0 | Thiết kế nghiệp vụ, dữ liệu, giao diện và kế hoạch | ✅ Đã có thiết kế |
| [1](#giai-doan-1) | Cơ sở dữ liệu, phân quyền và sổ hợp đồng | ✅ Đã triển khai trên ERP local |
| [2](#giai-doan-2) | Soạn thảo, AI đọc hợp đồng và duyệt nội bộ | ✅ Đã triển khai trên ERP local |
| [2.1](#giai-doan-2-1) | Hoàn thiện khởi tạo hợp đồng và thống nhất một Trợ lý Hợp đồng | Đã có hai phiên đọc theo ngữ cảnh · Chờ thử với OpenAI thật |
| [3](#giai-doan-3) | Thẩm định Pháp chế, Kế toán và chốt mức 1 | ✅ Đã triển khai trên ERP local |
| [4](#giai-doan-4) | Thương thảo và phê duyệt đồng thời | ✅ Đã triển khai trên ERP local |
| [4.1](#giai-doan-4-1) | Lưu Word trước, tạo PDF nền và đối chiếu thay đổi ngay tại đoạn | ✅ Đã triển khai trên ERP local |
| [4.2](#giai-doan-4-2) | So sánh sửa đổi trên Word và PDF | ✅ Đã triển khai trên ERP local |
| [4.3](#giai-doan-4-3) | Phiên bản, quyền sửa sau thẩm định và hai cấp duyệt riêng cho KHĐT | ✅ Đã triển khai trên ERP local |
| [4.4](#giai-doan-4-4) | Khóa tệp từ khi lưu, xác nhận toàn bộ chỉnh sửa và xuất PDF thương thảo có QR | ✅ Đã triển khai trên ERP local |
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

**Dùng thử** — Vào [Vai trò và phân quyền](http://localhost:4000/roles) → Hợp đồng để cấp quyền cho vai trò phù hợp. Người có quyền **Lập hợp đồng**, đang làm việc và có phòng công tác có thể mở [Sổ hợp đồng](http://localhost:4000/contracts), tạo và sửa thông tin nháp. Không có quyền nào được gán tự động. Rà lại các quyền hiện có, nhất là quyền đọc toàn bộ và các quyền đang gán cho DEFAULT trước khi dùng tệp thật.

<a id="giai-doan-2"></a>

## Giai đoạn 2 — Soạn thảo và duyệt nội bộ

### Cấu hình AI ban đầu

- [x] Bổ sung hai mã tác vụ đọc thông tin và đối chiếu bản ký. Từ mốc 2.1, quản trị dùng chung một cấu hình cho cả hai.
- [x] Xác định dữ liệu được xử lý nội bộ và phần được phép gửi sau khi ẩn danh. Thử trước với tài liệu giả.

### Khởi tạo và quản lý văn bản

- [x] Chọn mẫu từ Tài liệu hoặc tải Word/PDF. Gợi ý có nguồn, khi nhờ AI rà soát sẽ dùng hai phiên ở mốc 2.1, người lập kiểm tra và sửa.
- [x] Kiểm tra tệp trước khi lưu. Sau khi lưu, người lập cập nhật thông tin hồ sơ và trình V0. Tệp nguồn được khóa.
- [x] Đánh dấu, bình luận và trả lời theo đoạn. Giữ ý kiến đúng phiên bản khi thay đổi văn bản.

### Duyệt nội bộ

- [x] Duyệt qua Trưởng bộ phận nếu có, sau đó đến Trưởng phòng. Tự ghi nhận đúng cấp khi người lập phụ trách cấp đó.
- [x] Áp dụng [hai cấp duyệt riêng cho KHĐT](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#tham-dinh-khdt) theo thứ tự Trưởng phòng KHĐT → Ban QLDA, sau đó chuyển Pháp chế như thường lệ. Cần cấp hai quyền tương ứng tại /roles. Khi đồng duyệt, Trưởng phòng của người lập vẫn xác định theo hồ sơ phòng ban.
- [x] Trả bổ sung và trình lại từ đầu. Giải trình giữ số bản, trình nội dung đã sửa tạo bản mới.
- [x] Hiển thị người đang xử lý, lịch sử và thông báo từ chuông chung.

**Khi trình** chỉ cần tên và PDF tải lên hoặc kết xuất từ Word. Đơn vị độc lập qua Trưởng phòng. Đơn vị trực thuộc qua Trưởng bộ phận rồi Trưởng phòng. Hệ thống chuyển tới nhóm Pháp chế sau duyệt nội bộ. Kiểm tra quyền đọc toàn bộ và quyền lưu trữ trên các vai trò trước khi dùng tệp thật.

[Đọc PDF](../outputs/pc01-stage2/read-pdf.png) · [Soạn Word](../outputs/pc01-stage2/office-zoom-edited.png) · [Duyệt nội bộ](../outputs/pc01-stage2/review.png) · [Đánh dấu và góp ý](../outputs/pc01-stage2/review-highlight.png) · [Xem lại V1 trên điện thoại](../outputs/pc01-stage2-ui/v1-mobile-mark.png)

**Lần dùng thử 1** — Nam trình V0, Huy ghi nội dung thay thế và trả lại. Nam trình lại, ERP áp dụng chỉnh sửa thành V1. Nam mở lại được ý kiến trên V0.

<a id="giai-doan-2-1"></a>

## Giai đoạn 2.1 — Hoàn thiện khởi tạo hợp đồng

- [x] Đọc Word có số trang tự động ở chân trang. Phân biệt lỗi đọc tệp và lỗi kết xuất PDF.
- [x] Nhận Word/PDF hoặc mẫu Tài liệu ngay khi lập mới, gọi OpenAI hai lần và cho xem nguồn. Đổi hoặc gỡ tệp vẫn giữ dữ liệu đang có. Người lập chọn thay từng ô từ gợi ý mới.
- [x] **Phiên 1** · OpenAI đọc phần thông tin chung và các bên để điền hồ sơ, kể cả khi ERP chưa tìm được trường nào.
- [x] **Phiên 2** · OpenAI đọc nội dung điều khoản đã che định danh để phân loại số tiền, ngày tháng và trả các điểm cần kiểm tra kèm căn cứ. Xem [phạm vi và tiêu chí kiểm chứng](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#cấu-hình-ai-riêng-cho-hợp-đồng).
- [ ] Kiểm chứng hai phiên với phản hồi OpenAI thật trên các mẫu có bố cục khác nhau.
- [x] Dùng một Trợ lý Hợp đồng cho cả đọc và đối chiếu. [Nhập quy tắc và thử trước khi lưu](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#trợ-lý-hợp-đồng) tại [Quản trị AI → Theo tác vụ](http://localhost:4000/settings/ai). Đối chiếu bản ký vẫn ở giai đoạn 6.

**Dùng thử hai phiên** — Nam mở [Sổ hợp đồng](http://localhost:4000/contracts), bấm **Lập hợp đồng** và chọn tệp. Bấm **Nguồn** để kiểm tra thông tin đã điền. Mở **Rà soát điều khoản** để xem các đoạn cần lưu ý trước khi lưu nháp. Khi hủy, sổ không phát sinh hồ sơ. [Ảnh lập hợp đồng](../outputs/pc01-2-1/ra-soat.png) · [Ảnh thử quy tắc](../outputs/pc01-2-1/huong-dan.png).

<a id="giai-doan-3"></a>

## Giai đoạn 3 — Thẩm định và chốt mức 1

- [x] Pháp chế tự kết luận hoặc giao đích danh. Người đã giao được thu hồi hoặc giao lại khi lượt còn mở và đủ quyền.
- [x] Ghi nhận ý kiến và người kết luận. Kế toán trưởng duyệt trước Trưởng phòng Kế toán. Hai cấp chỉ nhận theo quyền. Nếu kiêm nhiệm, người đó phải duyệt hai lần riêng.
- [x] Trả bổ sung có lý do và trình lại từ cấp đầu. Chốt mức 1 khi đủ các quyết định của cùng bản và đợt. Chuyển bản chốt về người lập để thương thảo.

**Lần dùng thử 2** — Từ [Sổ hợp đồng](http://localhost:4000/contracts), mở **Chờ tôi xử lý**. Xem vai trò đang duyệt và người nhận tiếp theo. Thẻ **Tiến độ** hiển thị các kết luận của từng bên và bản chốt. [Kết quả kiểm thử](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#tiến-độ-và-kiểm-chứng).

<a id="giai-doan-4"></a>

## Giai đoạn 4 — Thương thảo và duyệt cuối

- [x] Người lập xác nhận toàn bộ chỉnh sửa để chốt bản đi thương thảo nếu có sửa đổi. Nếu giữ bản hiện hành, chọn **Chuyển duyệt đồng thời**. Khi tải lên tệp khác, nút này đổi thành **Gửi thẩm định lại** cho Pháp chế, Kế toán hoặc cả hai. Hai bên chạy song song, Kế toán trưởng duyệt trước Trưởng phòng Kế toán. Đủ kết luận thì về thương thảo.
- [x] Khi nội dung ổn định, mở cùng đợt cho Trưởng phòng người lập, người kết luận Pháp chế, Kế toán trưởng và Trưởng phòng Kế toán. Người kiêm hai cấp Kế toán xác nhận hai phiếu riêng.
- [x] Theo dõi đủ 4/4 trước khi chuyển sang **Chờ ký nháy**. Yêu cầu sửa dừng đợt và trả về thương thảo để thẩm định lại kể cả khi chưa tải tệp khác. Đợt mới tính lại các phiếu.

**Lần dùng thử 3** — [Mở Sổ hợp đồng](http://localhost:4000/contracts), chọn hồ sơ đang thương thảo. Thử yêu cầu sửa ở 3/4, gửi cả hai bên thẩm định lại và mở đợt duyệt mới. Kiểm tra chỉ chuyển sang Chờ ký nháy khi đủ 4/4 trên cùng bản trong đợt mới. [Kết quả kiểm thử](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#tien-do-giai-doan-4).

<a id="giai-doan-4-1"></a>

## Giai đoạn 4.1 — Lưu nháp Word và tạo PDF nền

- [x] Hiển thị thay đổi cạnh đoạn gốc. Từ mốc 4.4, quyền sửa nguồn và các thao tác chọn, hoàn tác riêng đã được gỡ.
- [x] ERP tạo lại PDF cho nháp Word còn thiếu bản xem. Nếu gặp lỗi, chọn **Thử lại**.
- [x] Chỉ trình hoặc chuyển bước thương thảo khi đã có đúng PDF của nháp. Bản đã trình giữ nguyên. [Cách thử và kết quả](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#dong-bo-pdf-nhap).

<a id="giai-doan-4-2"></a>

## Giai đoạn 4.2 — Xử lý đề xuất trên Word và PDF

- [x] So sánh câu gốc và nội dung thay thế trên thẻ Ý kiến và trên văn bản. Khi khoanh vùng chỉ ghi chú trao đổi.
- [x] Dùng **Tải PDF** trên bản đang xem. Giữ nguyên bản đã trình và nguồn Word nếu có. [Kết quả trước mốc 4.4](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#de-xuat-pdf).

<a id="giai-doan-4-3"></a>

## Giai đoạn 4.3 — Phiên bản và quyền sửa sau thẩm định

- [x] Bắt đầu từ V0. Trình lại văn bản đã sửa tăng số V. Giải trình giữ nguyên văn bản chỉ tăng đợt.
- [x] Tách bản đi thương thảo khỏi bản sau thương thảo. Giữ nguồn và ý kiến của từng phiên bản.
- [x] Giữ nguyên thì đồng duyệt. Có thay đổi thì **Tải bản sau thương thảo** và gửi thẩm định lại theo phạm vi đã chọn. [Ví dụ hai lần trả bổ sung và cách xử lý PDF](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#phien-ban-nghiep-vu).

<a id="giai-doan-4-4"></a>

## Giai đoạn 4.4 — Xác nhận chỉnh sửa và xuất PDF

- [x] Khóa nguồn từ lần lưu đầu. Người duyệt và thẩm định bôi chữ, ghi nội dung thay thế. Lời bình vẫn là trao đổi.
- [x] Sau thẩm định, người lập bấm **Xác nhận chỉnh sửa và xuất PDF**. ERP áp dụng tất cả, tạo một bản mới và tải PDF. Nếu không có chỉnh sửa thì dùng bản hiện tại.
- [x] Giữ nguyên tệp có chữ ký, tạo bản thương thảo riêng khi tách được dấu ký an toàn. Dừng toàn bộ khi có xung đột hoặc không đủ căn cứ. [Kiểm chứng trên bản sao HĐ-8](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#xac-nhan-pdf).
- [x] Xem hoặc tải PDF đi thương thảo có QR ở góc trái dưới từng trang. Quét mã mở đúng phiên bản và tệp theo quyền, kể cả khi hồ sơ đã sang bản mới. [Quy tắc tra cứu](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#qr-thuong-thao).

<a id="giai-doan-5"></a>

## Giai đoạn 5 — Ký nháy và trình ký

- [ ] Người lập xác nhận ký nháy bằng QR nhân sự.
- [ ] Đặt QR theo ID tệp bản in sau ký nháy ở góc trái dưới từng trang, kể cả phụ lục và tài liệu đính kèm.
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
| [Phụ lục hợp đồng](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#phụ-lục-hợp-đồng) theo PC01, liên kết về hợp đồng cha sau lưu trữ | Sau khi hoàn thiện luồng lưu trữ |
| So sánh các bản thương thảo và tóm tắt thay đổi | Cao |
| AI hỗ trợ Pháp chế và Kế toán rà soát điều khoản theo quy định nội bộ | Cao |
| Hỗ trợ soạn hợp đồng, tóm tắt nghĩa vụ và thời hạn | Trung bình |
| Số hóa hàng loạt hợp đồng cũ đã ký | Trung bình |
