# Lộ trình triển khai Hợp đồng PC01

**Sao Đỏ Group · 29/12/2026** · [Kế hoạch chi tiết](plans/CONTRACT-MANAGEMENT-CHECKLIST.md) · [Quy tắc nghiệp vụ](../.agents/rules/CONTRACT-MANAGEMENT-RULES.md) · [Thiết kế dữ liệu](THIET-KE-HOP-DONG.md)

## Tổng quan lộ trình

Bản thử có **6 giai đoạn**, **12 quyền** và **8 bảng dữ liệu**. KHĐT có hai luồng duyệt nội bộ. Ba cấp thẩm định làm lần lượt, còn bốn vai trò duyệt cuối cùng xem một bản chỉ đọc.

### Công cụ theo lượt xử lý

| Người đang xử lý | Ghi ý kiến và sửa trên ERP | Nộp lại Word, xử lý Track Changes và xem khác biệt | Quyết định chính |
| --- | --- | --- | --- |
| Trưởng phòng, Trưởng bộ phận, Ban QLDA | Có | Không | Duyệt nội bộ hoặc trả bổ sung |
| Pháp chế | Có | Có | Thẩm định, trả bổ sung, giao hoặc thu hồi việc theo quyền |
| Kế toán trưởng → Trưởng phòng Kế toán | Có | Có ở cả hai cấp | Thẩm định theo thứ tự, có thể trả bổ sung |
| Người lập sau thương thảo | Có | Có | Chọn bên thẩm định lại khi có thay đổi hoặc chuyển duyệt khi giữ nguyên |
| Bốn vai trò duyệt cuối | Chỉ đọc | Không | Duyệt hoặc từ chối. Đủ 4/4 chuyển sang ký nháy |
| Người lưu trữ | Xem bản đã ký | Nhập bản quét theo quyền | Đối chiếu, cập nhật sổ và quyết định lưu trữ |

Các thao tác Word cần nguồn DOCX. Thẩm định lại dùng cùng bộ công cụ với lần đầu. Khi chọn cả hai phòng, Pháp chế thực hiện trước hai cấp Kế toán.

### Tình trạng từng giai đoạn

| Giai đoạn | Nội dung | Trạng thái |
| --- | --- | --- |
| 0 | Thiết kế nghiệp vụ, dữ liệu, giao diện và kế hoạch | ✅ Đã có thiết kế |
| [1](#giai-doan-1) | Cơ sở dữ liệu, phân quyền và sổ hợp đồng | ✅ Đã triển khai trên ERP local |
| [2](#giai-doan-2) | Soạn thảo, AI đọc hợp đồng và duyệt nội bộ | ✅ Đã triển khai trên ERP local |
| [2.1](#giai-doan-2-1) | Hoàn thiện khởi tạo hợp đồng và thống nhất một Trợ lý Hợp đồng | Đã có luồng đọc tuần tự · Chờ thử với OpenAI thật |
| [3](#giai-doan-3) | Thẩm định Pháp chế và Kế toán | ✅ Đã triển khai trên ERP local |
| [4](#giai-doan-4) | Thương thảo và phê duyệt đồng thời | ✅ Đã triển khai trên ERP local |
| [4.1](#giai-doan-4-1) | Lưu Word trước, tạo PDF nền và đối chiếu thay đổi ngay tại đoạn | ✅ Đã triển khai trên ERP local |
| [4.2](#giai-doan-4-2) | So sánh câu trước và sau, gộp và tách nhiều đoạn Word từ bản xem PDF | ✅ Đã triển khai trên ERP local |
| [4.3](#giai-doan-4-3) | Phiên bản, đối chiếu Word tải lên hoặc sửa trong ERP sau thương thảo, chọn luồng duyệt KHĐT | ✅ Đã triển khai trên ERP local |
| [4.4](#giai-doan-4-4) | Tự chốt sau thẩm định, tải Word đã gộp và tải PDF có QR theo nhu cầu | ✅ Đã triển khai trên ERP local |
| [5](#giai-doan-5) | Ký nháy, QR và trình ký | ✅ Đã triển khai trên ERP local |
| [6](#giai-doan-6) | Số hóa, AI đối chiếu và lưu trữ | ✅ Đã chạy đối chiếu ảnh với OpenAI trên bản sao HĐ-18 và HĐ-21 · Chờ thử trọn luồng lưu trữ |

**Phạm vi kiểm chứng.** Sáu giai đoạn đã có trên bản thử. Còn thử trọn luồng bằng OpenAI thật, rà quyền vận hành và kiểm tra trọn luồng in, ký, quét giấy thực tế. [Kiểm tra lại các lượt bàn giao](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#kiem-tra-luong-pc01) đạt 24/24 ca qua các lần chạy.

**[HĐ-21](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#han-duyet-pc01) · Đã có cài đặt hạn từng bước.** Lượt mới dùng mặc định 1 ngày duyệt, 2 ngày thẩm định hoặc thời lượng riêng đã lưu. Tin giao việc hiện hạn của người nhận. [Chuông ERP](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#han-duyet-pc01) nhắc trước hạn và quá hạn, mỗi mốc một lần cho người còn lượt.

- [x] [HĐ-23](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#dung-ho-so) · Cất và làm tiếp nháp chưa trình. Tạm ẩn **Dừng hồ sơ** trước ký nháy. Giữ bộ lọc tra cứu hồ sơ đã dừng.
- [x] [HĐ-25](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#xoa-y-kien) · Xóa và hoàn tác ý kiến, ghi chú hoặc đề xuất của chính mình khi còn lượt.
- **Bảng và bố cục phức tạp.** Tải Word về máy, chỉnh sửa rồi tải lại theo quyền của bước. ERP tiếp tục đối chiếu nội dung sau khi nộp.

<a id="giai-doan-1"></a>

## Giai đoạn 1 — Xây dựng nền tảng

### 1.1. Cơ sở dữ liệu

- [x] Nhóm dữ liệu `hop_dong` gồm [tám bảng](THIET-KE-HOP-DONG.md) cho hồ sơ, tệp, phiên bản, lượt xử lý, ý kiến, cấu hình hạn, hạn và lần nhắc.
- [x] Liên kết đúng công ty, phòng ban, nhân sự và tài khoản. Kiểm tra khóa, chỉ mục và ràng buộc giữa các bảng.
- [x] Sao lưu, khôi phục thử, chạy migration trên bản sao và đối chiếu dữ liệu trước khi áp dụng.

### 1.2. Phân quyền

- [x] Bổ sung nhóm Hợp đồng tại Vai trò và phân quyền.
- [x] [12 quyền Hợp đồng](../src/lib/role-catalog.ts#L64) gồm lập, đọc toàn bộ, quản lý hợp đồng, duyệt KHĐT, duyệt Ban QLDA, thẩm định Pháp chế, giao việc thẩm định, duyệt Kế toán trưởng, duyệt Trưởng phòng Kế toán, nhập bản quét, quản lý lưu trữ và cài đặt hạn xử lý.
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

- [x] Chọn mẫu từ Tài liệu hoặc tải Word/PDF. Gợi ý có nguồn, khi nhờ AI rà soát sẽ dùng luồng đọc tuần tự ở mốc 2.1, người lập kiểm tra và sửa.
- [x] Kiểm tra tệp trước khi lưu. Sau khi lưu, người lập cập nhật thông tin hồ sơ và trình bản soạn thảo. Tệp nguồn được khóa.
- [x] Đánh dấu, bình luận và trả lời theo đoạn. Giữ ý kiến đúng phiên bản khi thay đổi văn bản.

### Duyệt nội bộ

- [x] Duyệt qua Trưởng bộ phận nếu có, sau đó đến Trưởng phòng. Tự ghi nhận đúng cấp khi người lập phụ trách cấp đó.
- [x] KHĐT [chọn luồng duyệt nội bộ](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#chon-luong-khdt) khi lập nháp. **Thông thường** mặc định theo quản lý nhân sự. **Qua Ban QLDA** đi theo hai quyền riêng ở `/roles` từ Trưởng phòng KHĐT đến Ban QLDA. Cả hai luồng tiếp tục tới Pháp chế. Giữ luồng khi trình lại và giữ phiếu Trưởng phòng theo nhân sự khi đồng duyệt.
- [x] Trả bổ sung và trình lại từ đầu. Giải trình giữ số bản, trình nội dung đã sửa tạo bản mới.
- [x] Hiển thị người đang xử lý, lịch sử và thông báo từ chuông chung.

**Khi trình** chỉ cần tên và PDF tải lên hoặc kết xuất từ Word. Đơn vị độc lập qua Trưởng phòng. Đơn vị trực thuộc qua Trưởng bộ phận rồi Trưởng phòng. Hệ thống chuyển tới nhóm Pháp chế sau duyệt nội bộ. Kiểm tra quyền đọc toàn bộ và quyền lưu trữ trên các vai trò trước khi dùng tệp thật.

[Đọc PDF](../outputs/pc01-stage2/read-pdf.png) · [Soạn Word](../outputs/pc01-stage2/office-zoom-edited.png) · [Duyệt nội bộ](../outputs/pc01-stage2/review.png) · [Đánh dấu và góp ý](../outputs/pc01-stage2/review-highlight.png) · [Xem lại bản cũ trên điện thoại](../outputs/pc01-stage2-ui/v1-mobile-mark.png)

**Lần dùng thử 1** — Nam trình bản soạn thảo, Huy ghi nội dung thay thế và trả lại. Khi Nam trình lại, ERP áp dụng chỉnh sửa thành bản soạn thảo lần 2. Nam mở lại được ý kiến trên bản đầu.

<a id="giai-doan-2-1"></a>

## Giai đoạn 2.1 — Hoàn thiện khởi tạo hợp đồng

- [x] Đọc Word có số trang tự động ở chân trang. Phân biệt lỗi đọc tệp và lỗi kết xuất PDF.
- [x] [Tài liệu kèm theo](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#tai-lieu-kem-theo) cho phép thêm tài liệu tham khảo vào hồ sơ, xem nhanh, tải bản mới và gỡ tệp của mình trong lượt hiện tại.
- [x] Nhận Word/PDF hoặc mẫu Tài liệu ngay khi lập mới, gọi OpenAI theo từng phần và cho xem nguồn. Đổi hoặc gỡ tệp vẫn giữ dữ liệu đang có. Người lập chọn thay từng ô từ gợi ý mới.
- [x] OpenAI đọc phần mở đầu, nhận diện các bên và định danh mới kèm nguồn.
- [x] Đọc tuần tự các nhóm điều khoản sau khi thay định danh đã biết. Xem [phương án C](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#cấu-hình-ai-riêng-cho-hợp-đồng).
- [ ] Kiểm chứng luồng đọc tuần tự với phản hồi OpenAI thật trên các mẫu có bố cục khác nhau.
- [x] Dùng một Trợ lý Hợp đồng cho cả đọc và đối chiếu. [Nhập quy tắc và thử trước khi lưu](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#trợ-lý-hợp-đồng) tại [Quản trị AI → Theo tác vụ](http://localhost:4000/settings/ai). Đối chiếu bản ký vẫn ở giai đoạn 6.

**Dùng thử luồng đọc tuần tự** — Nam mở [Sổ hợp đồng](http://localhost:4000/contracts), bấm **Lập hợp đồng** và chọn tệp. Bấm **Nguồn** để kiểm tra thông tin đã điền. Mở **Rà soát điều khoản** để xem các đoạn cần lưu ý trước khi lưu nháp. Khi hủy, sổ không phát sinh hồ sơ. [Ảnh lập hợp đồng](../outputs/pc01-2-1/ra-soat.png) · [Ảnh thử quy tắc](../outputs/pc01-2-1/huong-dan.png).

<a id="giai-doan-3"></a>

## Giai đoạn 3 — Thẩm định lần đầu

- [x] [Pháp chế, Kế toán trưởng và Trưởng phòng Kế toán tải Word để sửa trên máy](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#lam-viec-word-phap-che) với Track Changes bật sẵn ở lượt thẩm định lần đầu và thẩm định lại theo phạm vi được chọn. Khi nộp lại, ERP giữ tệp nộp, tự chấp nhận toàn bộ dấu sửa trên bản sao, hiển thị khác biệt và cho ghi ý kiến tiếp trên nháp. Khi giao rồi thu hồi, người nộp có thể xem lại tệp ở **Lượt trước**. Khi từng cấp kết luận, ERP bàn giao bản đã xử lý và giữ lịch sử đối chiếu theo lượt.
- [x] Pháp chế tự kết luận hoặc giao đích danh. Người đã giao được thu hồi hoặc giao lại khi lượt còn mở và đủ quyền.
- [x] Ghi nhận ý kiến và người kết luận. Kế toán trưởng duyệt trước Trưởng phòng Kế toán. Hai cấp chỉ nhận theo quyền. Nếu kiêm nhiệm, người đó phải duyệt hai lần riêng.
- [x] Người thẩm định được [sửa lại câu và lý do](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#đề-xuất-sửa-ngay-cạnh-điều-khoản) của chính mình trong lượt đang mở. Khi xuất bản chỉ áp dụng câu cuối đã lưu tại vị trí gốc. Có thể xem các cụm trùng và quay về mà không đổi vùng sửa.
- [x] Trả bổ sung có lý do và trình lại từ cấp đầu. Khi đủ quyết định của cùng bản và đợt, chuyển bản đã duyệt về người lập để thương thảo.

**Lần dùng thử 2** — Từ [Sổ hợp đồng](http://localhost:4000/contracts), mở **Chờ tôi xử lý**. Xem vai trò đang duyệt và người nhận tiếp theo. Thẻ **Tiến độ** hiển thị các kết luận của từng bên và bản chốt. [Kết quả kiểm thử](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#tiến-độ-và-kiểm-chứng).

<a id="giai-doan-4"></a>

## Giai đoạn 4 — Thương thảo và duyệt cuối

- [x] ERP tự chốt bản đi thương thảo khi cấp cuối đồng ý. Nếu giữ bản hiện hành, chọn **Chuyển duyệt đồng thời**. Khi lưu thay đổi trực tiếp hoặc tải lên tệp khác, nút này đổi thành **Gửi thẩm định lại** cho Pháp chế, Kế toán hoặc cả hai. Nếu chọn cả hai, xử lý tuần tự Pháp chế → Kế toán trưởng → Trưởng phòng Kế toán. Đủ kết luận thì về thương thảo.
- [x] Khi nội dung ổn định, mở cùng đợt cho Trưởng phòng người lập, người kết luận Pháp chế, Kế toán trưởng và Trưởng phòng Kế toán. Người kiêm hai cấp Kế toán xác nhận hai phiếu riêng.
- [x] Ở bước đồng duyệt, tài liệu chỉ đọc. Mỗi vai trò chỉ **Duyệt** hoặc **Từ chối**. Đủ 4/4 mới chuyển sang **Chờ ký nháy**. Một phiếu từ chối có lý do sẽ dừng đợt và trả về thương thảo để thẩm định lại kể cả khi chưa tải tệp khác. Đợt mới tính lại các phiếu.

**Lần dùng thử 3** — [Mở Sổ hợp đồng](http://localhost:4000/contracts), chọn hồ sơ đang thương thảo. Thử từ chối ở 3/4, gửi cả hai bên thẩm định lại, thử nộp Word tại Pháp chế và kiểm tra từng cấp Kế toán nhận đúng bản sạch trước khi mở đợt duyệt mới. Kiểm tra chỉ chuyển sang Chờ ký nháy khi đủ 4/4 trên cùng bản trong đợt mới. [Kết quả kiểm thử](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#tien-do-giai-doan-4).

<a id="giai-doan-4-1"></a>

## Giai đoạn 4.1 — Lưu nháp Word và tạo PDF nền

- [x] Hiển thị thay đổi cạnh đoạn gốc. Từ mốc 4.4, quyền sửa nguồn và các thao tác chọn, hoàn tác riêng đã được gỡ.
- [x] ERP tạo lại PDF cho nháp Word còn thiếu bản xem. Nếu gặp lỗi, chọn **Thử lại**.
- [x] Chỉ trình hoặc chuyển bước thương thảo khi đã có đúng PDF của nháp. Bản đã trình giữ nguyên. [Cách thử và kết quả](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#dong-bo-pdf-nhap).

<a id="giai-doan-4-2"></a>

## Giai đoạn 4.2 — Xử lý đề xuất trên Word và PDF

- [x] So sánh câu gốc và nội dung thay thế trên thẻ Ý kiến và trên văn bản. Khi khoanh vùng chỉ ghi chú trao đổi.
- [x] Dùng **Tải PDF** trên bản đang xem. Giữ nguyên bản đã trình và nguồn Word nếu có. [Kết quả trước mốc 4.4](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#de-xuat-pdf).
- [x] [Sửa nhiều đoạn trên bản xem PDF](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#sua-nhieu-doan) với nguồn Word. Đã thử gộp năm mục, tách thành hai và kiểm tra dàn trang trên bản sao hợp đồng số 12.

<a id="giai-doan-4-3"></a>

## Giai đoạn 4.3 — Phiên bản và quyền sửa sau thẩm định

- [x] Bắt đầu từ bản soạn thảo. Trình lại văn bản đã sửa tăng số phiên bản nội bộ. Giải trình giữ nguyên văn bản chỉ tăng đợt. [Tên tệp](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#phien-ban-nghiep-vu) giữ tên gốc và thêm số phiên bản, giai đoạn từ bản thứ hai.
- [x] Dùng **Bản hoàn thành thẩm định** để thương thảo. Nháp sửa trực tiếp trên ERP hoặc tệp mới tải lên là **Bản sau thương thảo**. Giữ nguồn và ý kiến của từng phiên bản.
- [x] Giữ nguyên thì đồng duyệt. Có thay đổi thì chọn **Sửa trên ERP** hoặc **Tải tệp lên** và gửi thẩm định lại theo phạm vi đã chọn. Tạm tắt **Sửa Word** bằng ONLYOFFICE để tránh đổi bố cục. Tệp Word tải lên được [so sánh với bản Word chốt cùng lượt](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#vi-tri-thuong-thao). Thẻ **Thay đổi** nhóm các chỉnh sửa Word và ERP theo người và lượt xử lý để đối chiếu và tìm đúng đoạn trên từng bản. Người thẩm định bôi đen trực tiếp trên bản sau thương thảo để góp ý và theo dõi trao đổi trong **Ý kiến**. [Ví dụ hai lần trả bổ sung và cách xử lý PDF](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#phien-ban-nghiep-vu).

<a id="giai-doan-4-4"></a>

## Giai đoạn 4.4 — Tự chốt bản hoàn thành thẩm định

- [x] Khóa nguồn từ lần lưu đầu. Người duyệt và thẩm định bôi chữ, ghi nội dung thay thế. Lời bình vẫn là trao đổi.
- [x] Tải Word gộp chỉnh sửa theo yêu cầu. Cấp cuối đồng ý thì ERP tự chốt cả hai vòng, dùng lại bản không đổi. Người lập sửa Word sau thương thảo trên ERP, tải lên có xác nhận ghi đè nháp của lượt mình, rồi gửi thẩm định lại. [Chi tiết](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#xac-nhan-pdf).
- [x] Giữ nguyên tệp có chữ ký, tạo bản thương thảo riêng khi tách được dấu ký an toàn. Dừng toàn bộ khi có xung đột hoặc không đủ căn cứ. [Kiểm chứng trên bản sao HĐ-8](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#xac-nhan-pdf).
- [x] Xem hoặc tải PDF đi thương thảo có QR ở góc trái dưới từng trang. Quét mã mở đúng phiên bản và tệp theo quyền, kể cả khi hồ sơ đã sang bản mới. [Quy tắc tra cứu](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#qr-thuong-thao).

<a id="giai-doan-5"></a>

## Giai đoạn 5 — Ký nháy và trình ký

- [x] Người lập xác nhận ký nháy bằng QR nhân sự.
- [x] Đặt QR theo ID tệp bản in sau ký nháy ở góc trái dưới từng trang, kể cả phụ lục và tài liệu đính kèm.
- [x] Xuất PDF để in trình Tổng Giám đốc. Bàn giao ngay bản số cho Kế toán phụ trách lưu trữ. [Quyền lưu trữ](../.agents/rules/CONTRACT-MANAGEMENT-RULES.md#ký-nháy-và-bàn-giao-bản-số) vẫn mang tên Văn thư.

**Lần dùng thử 4** — Rà quyền lưu trữ trước khi ký. Mở ERP qua địa chỉ dùng chung, chọn **Ký nháy và bàn giao**, kiểm tra phiên bản và tệp kèm rồi xác nhận. In thử [bộ PDF](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#ky-nhay), quét QR và kiểm tra Kế toán nhận hồ sơ ở trạng thái **Chờ bản quét**.

<a id="giai-doan-6"></a>

## Giai đoạn 6 — Số hóa, đối chiếu và lưu trữ

- [x] Người lập được nhập bản quét của hồ sơ mình và xem kết quả. Kế toán vẫn có thể nhập hoặc giao nhập thay và nhận [hạn kiểm tra từ lần tải gần nhất](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#han-duyet-pc01). ERP ghép trang với bộ đã ký nháy, hiển thị tiến độ theo nhóm AI và trả kết quả theo mức ưu tiên kèm vị trí từng trang. Trợ lý Hợp đồng so [từng cặp vùng ảnh](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#doi-chieu-ban-ky) bằng các phiên OpenAI độc lập. Chỉ dùng OCR cho cả bộ khi không kết nối được AI. Giữ riêng cảnh báo QR, ký nháy và vùng chưa rõ.
- [x] Hiển thị hai bản cạnh nhau, chỉ rõ điều khoản, số tiền, ngày tháng khác nhau, trang thiếu và vùng không đọc được. Chọn trong ba nhóm Có thay đổi, Mờ hoặc không rõ và Nghi lỗi nhận dạng để xem điểm ưu tiên, lý do và độ tin cậy AI nếu có.

| Nhóm | Điểm ưu tiên | Ví dụ |
| --- | --- | --- |
| Có thay đổi | 90–100 | Sai số, khác câu chữ rõ ràng, thiếu hoặc thừa trang |
| Mờ hoặc không rõ | 50–89 | Nét chữ bị đè, vùng bị che, mã QR không đọc được |
| Nghi lỗi nhận dạng | 1–49 | Dễ nhầm ký tự, dấu thanh, nhiễu ảnh hoặc định dạng |

Điểm dùng để xếp thứ tự kiểm tra. Độ tin cậy AI lấy mức thấp hơn giữa tự đánh giá khả năng đọc vùng ảnh và nhận định về sai khác. ERP tách chữ ký, con dấu và trang không có cảnh báo ra khỏi số mục cần kiểm tra. [Ảnh minh họa trên bản sao HĐ-21](../outputs/hd21-compare-audit/hd21-desktop.png).

- [x] Khi phát hiện sai khác, gửi thông báo chỉ xem cho Pháp chế và hai cấp Kế toán. Các bên trao đổi trực tiếp với người phụ trách lưu trữ.
- [x] Kế toán phụ trách lưu trữ quyết định lưu, chờ xác nhận lại hoặc hủy. Khi lưu, chỉ cần tích xác nhận đã nhận đủ bản giấy đã ký. Nơi lưu và ghi chú đều tùy chọn. Giữ hồ sơ, tệp, báo cáo và lịch sử cả khi hủy.
- [x] Bổ sung dữ liệu sổ khi lưu trữ từ gợi ý có nguồn trên bản quét hoặc nhập tay. Sau khi hoàn thành, người lập còn quyền lập, người có quyền lưu trữ trong phạm vi hồ sơ hoặc người quản lý hợp đồng cùng công ty có thể [cập nhật thông tin](../src/components/contracts/ContractRegisterEditDialog.tsx) và xem lịch sử mà vẫn giữ nguyên bộ đã ký.

- [ ] **Lần dùng thử 5** — Rà quyền lưu trữ, thử trọn quy trình với máy quét và giấy thực tế, bộ giấy khớp và có thay đổi, kết nối OpenAI thật. Xem [cách dùng và giới hạn](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#doi-chieu-ban-ky).

## Theo dõi trong quá trình dùng thử và kiểm tra VPS

| Phạm vi | Cách kiểm tra |
| --- | --- |
| HĐ-26 · Word | Cho Pháp chế và Kế toán thử hợp đồng dài có ảnh, bảng và ngắt trang. So bản do ERP gộp với bản Accept All trong Word. |
| HĐ-01, HĐ-12, HĐ-13 · Đọc và đối chiếu | Thử OpenAI thật với mẫu được phép dùng. In, ký, quét và đối chiếu cả bộ khớp lẫn bộ có sai khác. |
| HĐ-08 đến HĐ-10 · Quyền và bàn giao | Rà người nhận, quyền xem giữa các phòng, thẩm định lại nhiều vòng, đồng duyệt 4/4 và lưu trữ theo phân công thực tế. |
| HĐ-21 · Nhắc hạn | Thử nhắc đúng giờ trên máy chủ dùng chung và kiểm tra chuông của người nhận. |
| Hiệu năng và kết nối | Đo thời gian mở tệp, lưu và xuất PDF. Kiểm tra mất kết nối và giữ vị trí đang đọc khi chuyển bước. |
| VPS | Kiểm tra bản triển khai, cảnh báo khi dựng ứng dụng, sao lưu và phục hồi trên môi trường máy chủ. |

## Hướng mở rộng sau bản thử

HĐ-23 · Xem xét tạm dừng, thông báo cho người liên quan và phục hồi hồ sơ đúng bước. Phương án Trưởng phòng duyệt còn chờ quyết định.

| Hạng mục | Ưu tiên đề xuất |
| --- | --- |
| [Phụ lục hợp đồng](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#phụ-lục-hợp-đồng) theo PC01 | Đã lập được phụ lục từ Sổ hợp đồng và thẻ Thông tin của hợp đồng gốc. Tiếp theo là hiển thị danh sách phụ lục đã duyệt lưu khi tra cứu hợp đồng gốc. |
| [Kiểm tra bố cục bảng khi chuyển Word sang PDF](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#kiem-tra-bo-cuc) | Để sau khi hoàn thành PC01, kể cả giai đoạn 6 |
| HĐ-26, bước 6 · Tóm tắt thay đổi Word và phân tích tác động đến tiền, thời hạn, nghĩa vụ và các điều khoản liên quan | Cao · Chưa triển khai |
| [HĐ-20 · Nhập lại bản đã ký nháy ERP](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#nhap-ban-da-ky-nhay) | Chờ quyết định cách xử lý sau khi đủ 4/4 |
| Đối chiếu PDF tải lại | Để sau |
| AI hỗ trợ Pháp chế và Kế toán rà soát điều khoản theo quy định nội bộ | Cao |
| Hỗ trợ soạn hợp đồng, tóm tắt nghĩa vụ và thời hạn | Trung bình |
| Số hóa hàng loạt hợp đồng cũ đã ký | Trung bình |
