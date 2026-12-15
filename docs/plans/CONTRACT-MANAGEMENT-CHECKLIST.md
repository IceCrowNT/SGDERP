# Soạn thảo, thẩm định và quản lý hợp đồng (PC01)

Cập nhật **15/12/2026**. Đã chốt [luồng nghiệp vụ PC01](../../.agents/rules/CONTRACT-MANAGEMENT-RULES.md#luồng-pc01) cho tính năng Hợp đồng độc lập. Đã vẽ lại [sơ đồ dọc](../../outputs/hop-dong-pc01-20261214/01-quy-trinh.svg) và [bản PDF](../../outputs/hop-dong-pc01-20261214/01-quy-trinh.pdf) trên máy. Thiết kế năm bảng vẫn là **đề xuất, chưa triển khai**. [A. Đặc tả](#a-đặc-tả-yêu-cầu) · [B. Kỹ thuật](#b-thiết-kế-kỹ-thuật) · [Thiết kế DB](#thiết-kế-db-cần-giữ)

## A. Đặc tả yêu cầu

### Làm việc trên một hợp đồng

Người lập mở hợp đồng từ mẫu hoặc tệp Word/PDF, xử lý trên web rồi trình trưởng phòng. Mỗi người thẩm định cần thấy đúng bản, biết phần đang cần xử lý và có thể đánh dấu điều khoản ngay tại đó. Thẻ Hợp đồng hiện có chỉ hiển thị dữ liệu minh họa. [Bộ ảnh PC01 cục bộ](../../outputs/hop-dong-pc01-20261214/xem-bo-anh.html) · [Khảo sát nghiệp vụ PC01](../strategy/MO-HINH-DU-LIEU-QUAN-TRI-VA-TICH-HOP-1OFFICE.md#4-cấu-trúc-sâu-và-tri-thức-ngầm-trong-quy-trình)

### Đối chiếu cách làm ĐNTT

| Tình huống | ĐNTT hiện hành | Hợp đồng PC01 |
| --- | --- | --- |
| Ai quyết định bước tiếp? | Kế toán quy định thứ tự các cấp trong mã nguồn. SOP cung cấp thông tin nghiệp vụ. Phiếu đề xuất đã hoàn tất là căn cứ tùy chọn. | Hợp đồng tự xử lý PC01, gồm cả đường quay lại và điều kiện chuyển sang ký. |
| Trình lần đầu | Người đề nghị xác nhận gửi, sau đó trưởng phòng, kế toán, kế toán trưởng, giám đốc tài chính và tổng giám đốc lần lượt duyệt. | Trưởng phòng duyệt, Pháp chế rồi Kế toán thẩm định. Bản chốt mức 1 là căn cứ để người lập thương thảo. |
| Trả bổ sung | Mọi cấp có thể trả kèm lý do. Cùng mã phiếu, tăng lần trình và quay lại trưởng phòng. | Mọi yêu cầu bổ sung về người lập. Khi thương thảo có thay đổi, người lập chọn Pháp chế, Kế toán hoặc cả hai thẩm định lại rồi tiếp tục thương thảo. |
| Duyệt trước khi ký | Một quyết định cho mỗi cấp trong một lần trình. | Khi người lập xác nhận nội dung không còn thay đổi, trưởng phòng của người lập và hai người đã thẩm định cùng duyệt một bản. Đủ ba người đồng ý mới ký nháy. |
| Kết quả | Tổng giám đốc duyệt xong thì có hạn thanh toán và bộ phiếu để in. Thực chi là nghiệp vụ tiếp theo. | Người lập xác nhận trên ERP đồng thời ký nháy. Bản giấy trình Tổng Giám đốc ký rồi chuyển Văn thư. Bản số chỉ được lưu chính thức và hồ sơ chỉ hoàn thành sau khi người có vai trò lưu trữ hợp đồng duyệt lần cuối. |

Đối chiếu [thứ tự và quyền ĐNTT](../../src/lib/payment-request.ts), [xử lý quyết định](../../src/actions/payment-request.ts), [phạm vi duyệt và liên kết phiếu đề xuất](../../src/lib/payment-request-access.ts) và [plan Kế toán](ACCOUNTING-REQUESTS-CHECKLIST.md#trang-đntt-và-các-bước-tiếp-theo). Đề xuất học cách gắn lượt xem với bản văn của SAP và cách phân biệt duyệt tuần tự với duyệt song song của Oracle. Thành phần từng đợt là lựa chọn nghiệp vụ của Sao Đỏ. [SAP Ariba – Multiple Task Rounds](https://help.sap.com/docs/strategic-sourcing/managing-projects-teams-documents-and-tasks/multiple-task-rounds-and-document-version-tracking-7cfa1de571ea1014a2c387b611fe45c4) · [Oracle – Contract Approval](https://docs.oracle.com/en/cloud/saas/sales/fascc/how-contract-approval-works.html)

### Tình huống để nghiệm thu

| Mã | Kết quả cần thấy trên hồ sơ |
| --- | --- |
| HĐ-01 | Người lập dùng mẫu hoặc tải Word/PDF. Sau khi trình, trưởng phòng mở từ chuông và thấy đúng bản, người trình và việc cần quyết định. Tài khoản có đủ quyền Hợp đồng xử lý được khi chưa được cấp quyền Quy trình. |
| HĐ-02 | Trưởng phòng đánh dấu Điều 5 của V1 và trả có lý do. Người lập sửa, trả lời và trình V2 cùng mã. Vẫn mở đúng đoạn V1 khi điều khoản đổi trang, kể cả vùng khoanh trên bản quét. |
| HĐ-03 | Chỉ sau khi trưởng phòng, Pháp chế và Kế toán xử lý theo thứ tự mới có bản chốt mức 1. Người lập thương thảo, đổi hạn thanh toán từ 15 lên 30 ngày và chọn riêng Kế toán thẩm định lại. Thử thêm các vòng chọn riêng Pháp chế và chọn cả hai. Mỗi vòng đều về người lập thương thảo tiếp. |
| HĐ-04 | Người lập xác nhận không còn thay đổi ngay lần đầu hoặc sau nhiều vòng. Ba người được giao đồng thời, kể cả khi vòng trước chỉ thẩm định lại một bên. Hai người đồng ý vẫn chưa thể ký nháy. Đủ ba người đồng ý cùng bản mới chuyển một lần. Trả bổ sung về người lập và giữ ý kiến trên bản đã xem. |
| HĐ-05 | Người lập xác nhận một lần để ký nháy. Người lập in bản giấy trình Tổng Giám đốc ký, Văn thư nhận bản đã ký. Người có vai trò lưu trữ nhận đúng bản số đã ký nháy. Hồ sơ còn chờ khi mới nhận bản số, chỉ hoàn thành sau khi người lưu trữ duyệt và bản số được lưu chính thức. |
| HĐ-06 | Trường hợp số hóa hợp đồng cũ được đề xuất riêng. Văn thư đối chiếu thông tin với bản quét, lưu nguồn và nơi giữ bản giấy. |

**Cần chốt** ai duyệt khi trưởng phòng tự lập, cách xác định người tham gia duyệt cuối nếu người thẩm định thay đổi giữa các vòng, bước trình lại sau khi bổ sung và cách xử lý các lượt còn chờ nếu một người trả sửa trong đợt duyệt đồng thời. Chưa xác định có cần ghi nhận việc Văn thư nhận bản giấy trên ERP trước khi duyệt lưu trữ hay không.

**AI đề xuất.** Ưu tiên dùng khả năng đọc Word/PDF sẵn có để gợi ý cho người lập hoặc Văn thư các trường hợp đồng kèm trang nguồn. Cần bổ sung kiểm tra quyền tệp theo hợp đồng và bước người dùng xác nhận. Việc tìm điều khoản đã chuyển vị trí giữa hai bản nên thử sau. Người thẩm định xác nhận yêu cầu đã được xử lý. [Khả năng đọc tệp](../../.agents/rules/AI-ASSISTANT-RULES.md#tệp-đính-kèm-và-phân-tích)

## B. Thiết kế kỹ thuật

### Thiết kế DB cần giữ

**Phương án độc lập để đánh giá.** Năm bảng mới dự kiến thuộc nhóm `hop_dong`. Dùng lại công ty, phòng, nhân sự, tài khoản, phân quyền, nhật ký và chuông chung. Hợp đồng tự lưu trạng thái và từng lượt xử lý. Mọi thao tác trên PC01 dùng quyền và dữ liệu Hợp đồng, kể cả khi đi từ chuông hay hộp việc.

| Bảng dự kiến | Trường và trách nhiệm |
| --- | --- |
| `hop_dong` | `company_id`, `ma` nội bộ duy nhất trong công ty, `so_hop_dong` tùy chọn, tên, đối tác, giá trị, tiền tệ, phòng, người lập, hiệu lực và nơi giữ bản giấy. `trang_thai` chỉ giai đoạn, `dot_xu_ly` xác định đợt hiện tại, `phien_ban_ghi` phát hiện thao tác trên dữ liệu cũ. |
| `tep_hop_dong` | Nguồn tải lên, bản lưu khi soạn, PDF trình, chứng từ, bản ký. Giữ loại, khóa kho riêng, tên, MIME, dung lượng, SHA-256, tài khoản và thời điểm tạo. Bản ký có thể trỏ về bản đã duyệt qua `phien_ban_da_duyet_id`. |
| `phien_ban_hop_dong` | Chốt nội dung và thông tin tại thời điểm trình, có số phiên bản duy nhất trong hợp đồng, người và thời điểm chốt. `tep_nguon_id` và `tep_pdf_id` cùng trỏ một tệp nếu nguồn chính là PDF dùng để xem. |
| `luot_xu_ly_hop_dong` | Mỗi lần giao cho một vai trò ghi hợp đồng, phiên bản, đợt, bước, vai trò, người nhận nếu đích danh, trạng thái chờ, thời điểm giao. Khi kết thúc ghi người thực hiện, quyết định, lý do và thời điểm. Ghi nhận cả lần trình của người lập. |
| `y_kien_hop_dong` | Ý kiến gắn đúng phiên bản và tác giả. Có thể trỏ tới lượt xử lý và ý kiến gốc qua `parent_id`. Giữ nội dung, trạng thái, thời điểm và `vi_tri` JSONB tùy chọn gồm trang, vùng đánh dấu theo tỷ lệ, câu trích và ngữ cảnh. Phản hồi V2 trỏ về ý kiến V1 cùng hợp đồng. |

Sơ đồ rút gọn gồm năm bảng dự kiến và hai ví dụ về bảng dùng chung đã có là `phong_ban`, `tai_khoan`. Các đường biểu diễn khóa ngoại. Vùng đánh dấu nằm trong bản ghi ý kiến.

```mermaid
erDiagram
    phong_ban ||--o{ hop_dong : "phụ trách"
    tai_khoan ||--o{ hop_dong : "lập"
    hop_dong ||--o{ tep_hop_dong : "lưu tệp"
    hop_dong ||--o{ phien_ban_hop_dong : "chốt nội dung"
    tep_hop_dong ||--o{ phien_ban_hop_dong : "nguồn"
    tep_hop_dong ||--o{ phien_ban_hop_dong : "PDF thẩm định"
    phien_ban_hop_dong |o--o{ tep_hop_dong : "căn cứ cho bản ký"
    phien_ban_hop_dong ||--o{ luot_xu_ly_hop_dong : "giao từng vai trò"
    phien_ban_hop_dong ||--o{ y_kien_hop_dong : "được góp ý"
    luot_xu_ly_hop_dong |o--o{ y_kien_hop_dong : "ghi trong lượt"
    y_kien_hop_dong |o--o{ y_kien_hop_dong : "phản hồi"
```

### Xử lý và phân quyền dự kiến

- **Bản văn và đợt xử lý.** V1 có thể đi từ trưởng phòng qua Pháp chế đến Kế toán. Khi cần hỏi lại một bên về cùng văn bản, mở đợt mới trên V1. Chốt nội dung đã sửa tạo V2. Lưu nháp nhiều lần chỉ phát sinh tệp làm việc. Số phiên bản ghi của hồ sơ phục vụ chống ghi đè.
- **Phân công.** Người lập sửa khi nháp hoặc được trả và mặc định phụ trách thương thảo. Đề xuất tra trưởng phòng theo phòng trên hồ sơ. Mỗi đợt mở một dòng chờ cho từng vai trò bắt buộc, duy nhất theo hợp đồng, đợt, bước và vai trò. Đợt duyệt đồng thời giao đích danh cho trưởng phòng của người lập và hai người đã thẩm định pháp chế, kế toán. Người khác cùng quyền không thể quyết định thay. Người xử lý cần đúng công ty, quyền và lượt hiện hành. Khi thiếu người nhận, báo rõ vai trò còn thiếu trước khi chuyển.
- **Quyết định.** Khóa hợp đồng và lượt đích, kiểm tra lại bản chốt, đợt, trạng thái và quyền. Mỗi lượt chỉ chốt một lần. Các bên cùng đợt có thể quyết định độc lập. Kiểm tra đủ kết quả bắt buộc của đúng bản, bước và đợt trước khi mở bước sau. Đề xuất khi trả sửa thì đóng các lượt chờ còn lại của đợt, giữ lịch sử, mở đợt mới khi trình lại. Ghi quyết định, trạng thái, nhật ký và thông báo trong một giao dịch. Dùng mã yêu cầu chống gửi lặp.
- **Chuông.** Báo đúng người nhận khi chuyển bước. Báo người lập khi có yêu cầu bổ sung, khi có bản chốt mức 1, khi các bên được chọn đã thẩm định lại xong và khi đủ ba người duyệt để ký nháy. Khi người lập xác nhận nội dung không còn thay đổi, báo đồng thời ba người cần duyệt. Khi người lập ký nháy, báo người có vai trò lưu trữ hợp đồng. Cần bổ sung tham chiếu lượt Hợp đồng trong chuông chung, chống trùng theo sự kiện và tài khoản. Liên kết mở đúng hợp đồng và phiên bản sau khi kiểm tra lại quyền. [Quy tắc thông báo](../../.agents/rules/PROFILE-DASHBOARD-RULES.md#thông-báo-theo-tài-khoản-cho-mọi-phân-hệ)
- **Tệp và ý kiến.** Sao chép mẫu được phép xem hoặc nhận tệp tải lên, giữ nguồn trong kho riêng. Kiểm tra quyền hồ sơ khi mở, tải xuống hay bình luận. Đề xuất giới hạn chia sẻ trong phạm vi người được phép đọc hồ sơ. Chờ ERP nhận bản lưu và PDF trước khi trình, lỗi chuyển đổi giữ nháp. Giữ nguyên tệp đã chốt. Nếu không xác định được vùng tương ứng trên V2, hiển thị đoạn gốc để đối chiếu. [Lưu phiên Word](../../src/app/api/office/library/callback/route.ts) · [W3C – Text Quote Selector](https://www.w3.org/TR/annotation-model/#text-quote-selector)
- **Toàn vẹn.** Dùng khóa ghép kiểm tra cùng công ty, hợp đồng và phiên bản khi liên kết lượt với ý kiến. Cho phép nối phản hồi khác phiên bản trong cùng hợp đồng. Chặn xóa dây chuyền lịch sử. Mã nội bộ dùng sequence, số bản và số đợt tăng dưới khóa hồ sơ. Khi triển khai, thử migration trên bản sao, kiểm tra cả thông báo cũ và phục hồi đồng bộ DB với kho tệp.

### Tiến độ và kiểm chứng

- [x] Đối chiếu sơ đồ và bảy màn hình minh họa với mô hình ĐNTT. Tách thiết kế PC01 thành plan Hợp đồng độc lập.
- [x] Vẽ lại PC01 theo chiều dọc với bản chốt mức 1, vòng thương thảo, duyệt đồng thời, ký nháy và hai đường đi của bản giấy, bản số.
- [ ] Chốt các ngoại lệ ở phần A trước khi thiết kế migration.
- [ ] HĐ-01, HĐ-02. Thử mẫu, Word, PDF, bản scan, lỗi lưu, gửi lặp và trả sửa V1 → V2. Thử đổi trang, mất quyền, liên kết cũ và truy cập chéo công ty.
- [ ] HĐ-03, HĐ-04. Thử đủ ba phương án thẩm định lại, nhiều vòng và trường hợp không thay đổi. Kiểm tra đúng người, đúng bản, quyết định đồng thời, trả sửa khi bên kia đang mở và thiếu người nhận bước sau.
- [ ] HĐ-05. Thử ký nháy, in, chuyển bản số, duyệt lưu trữ và tra cứu đúng hồ sơ hoàn thành.
- [ ] HĐ-06. Thử nhập hợp đồng cũ, kiểm tra quyền và khôi phục dữ liệu nếu triển khai số hóa hồ sơ cũ.
