# Tài liệu quy trình và QR hồ sơ

Cập nhật **03/12/2026**. Phiếu đầu ra và bản in tài liệu đính kèm dùng QR hồ sơ ở góc dưới bên phải mỗi trang. Thay phiên bản nguồn, gỡ mềm, bổ sung chứng từ sau hoàn tất, gắn tệp từ chat và tải riêng QR còn trong kế hoạch.

[Rule Quy trình](../../.agents/rules/WORKFLOW-RULES.md#qr-hồ-sơ-và-tài-liệu) · [Plan Quy trình](WORKFLOW-CHECKLIST.md) · [A. Yêu cầu](#a-đặc-tả-yêu-cầu) · [B. Kỹ thuật](#b-thiết-kế-kỹ-thuật).

## A. Đặc tả yêu cầu

### A.1. Mục tiêu và quyết định

| Tác vụ đã có | Người dùng thấy gì |
| --- | --- |
| Mở **Quy trình → Kho tài liệu** | Tải bản mẫu Word mặc định của công ty và tìm lại hồ sơ đã hoàn tất trong phạm vi được xem. |
| Hoàn tất bất kỳ mẫu quy trình nào trong công ty đã có biểu mẫu | ERP điền một phiếu cho hồ sơ đó. Bảng xử lý ghi từng lượt thực tế, người thực hiện, thời điểm, quyết định và ý kiến. |
| Mở **Kết quả xử lý → Tải phiếu Word** | Tải bản phiếu đã lưu. Hồ sơ hoàn tất trước khi có kho được lập phiếu ở lần tải đầu. |
| Mẫu có [biểu mẫu văn bản](WORKFLOW-CHECKLIST.md#phiếu-khởi-tạo-và-nội-dung-làm-việc-tại-bước) | Phiếu Word ghi câu trả lời của khối Bắt đầu trong phần nội dung và câu trả lời đã nộp từng lượt trong bảng xử lý. Bản PDF được tạo từ phiếu Word đó. |
| Mở **Kết quả xử lý → Xem và in phiếu** | Xem phiếu đã điền trong thẻ PDF mới. Dùng nút máy in của trình duyệt để chọn máy in, trang và số bản. |

Business Central cũng cho xem báo cáo trước khi in. Sao Đỏ dùng trình đọc PDF của trình duyệt để người dùng xem đúng trang sắp in và quay về hồ sơ bằng cách đóng thẻ. [Hướng dẫn xem và in báo cáo của Microsoft](https://learn.microsoft.com/en-us/dynamics365/business-central/ui-work-report)

Sử dụng một mẫu Word cấp tổ chức giúp quản trị viên duy trì thể thức chung và từng hồ sơ giữ được kết quả riêng. Dynamics 365 cũng cho áp dụng mẫu Word lên dữ liệu của một bản ghi. Sao Đỏ chọn thời điểm sinh phiếu ngay khi hoàn tất. [Microsoft Learn – Mẫu Word trong Dynamics 365](https://learn.microsoft.com/en-us/power-platform/admin/using-word-templates-dynamics-365)

Mỗi hồ sơ đang tồn tại có QR mở đúng hồ sơ theo quyền. Tài liệu tải lên và tài liệu được sinh cho hồ sơ tự có bản PDF để in với QR ở góc dưới bên phải. Giữ nguồn để chỉnh sửa/đối chiếu; bản in có QR là đầu ra riêng.

| Nội dung | Trạng thái và phương án |
| --- | --- |
| Địa chỉ QR | **Đã chốt:** lấy giao thức, máy chủ và cổng của trang đang mở, như tài sản. Không cấu hình tên miền hoặc thêm env. |
| Đích quét | ID của một hồ sơ `/workflows/{id}`; không phải ID mẫu. Người quét đăng nhập và cần quyền đọc hồ sơ. |
| Nguồn tài liệu | Tải lên trong hồ sơ, sinh từ mẫu trong ngữ cảnh hồ sơ, hoặc chủ tệp chủ động gắn kết quả AI vào hồ sơ. Tệp chat riêng không tự chia sẻ. |
| Bản gốc/bản in | Đề xuất giữ nguyên nguồn; tự tạo bản PDF có QR sau khi gắn tệp thành công. Tải bản gốc và tải/in bản QR là hai thao tác có nhãn rõ. |
| Trang áp dụng | Mọi trang có QR 22 mm ở góc dưới bên phải. Với tệp đính kèm, dành chân trang 38 mm và đặt QR cách mép phải, mép dưới 8 mm. Chờ thử máy in vật lý. |
| Tài liệu sau hoàn thành | Đề xuất cho người lập bổ sung chứng từ như hóa đơn taxi, ghi rõ “Bổ sung sau hoàn thành”; không đổi nội dung đã duyệt hoặc chạy lại quy trình. |
| Đổi địa chỉ truy cập | QR mới theo địa chỉ mới. Bản đã tải/in giữ nguyên URL; không tự chuyển dữ liệu local sang VPS hoặc sửa giấy đã in. |

Tham chiếu: [Location.origin](https://developer.mozilla.org/en-US/docs/Web/API/Location/origin) cung cấp địa chỉ gốc của trang, phù hợp khả năng đang dùng tại tài sản. [SharePoint Document IDs](https://support.microsoft.com/en-us/sharepoint/admin/enable-and-configure-unique-document-ids) là dịch vụ phải bật, sau đó tự cấp ID để theo dõi tài liệu; không đồng nghĩa tự chèn QR. [Acrobat watermark](https://helpx.adobe.com/acrobat/desktop/edit-documents/add-backgrounds-and-watermarks/add-watermarks.html) hỗ trợ tùy chọn vị trí, kích thước và phạm vi trang. Vị trí góc dưới bên phải là lựa chọn của Sao Đỏ. Sao Đỏ chọn dùng lại địa chỉ hiện hành và bộ xuất PDF chung để giảm cấu hình; đánh đổi là bản in gắn với môi trường lúc xuất và một số nguồn phải thu nhỏ để có chỗ đặt QR.

### A.2. Luồng sử dụng và giao diện

**Sơ đồ mục tiêu.** Bản thử đã có tải nguồn và in theo từng hồ sơ. Gắn tệp từ chat và tải QR riêng là các bước mở rộng. Hồ sơ cần lưu thành công, có ID trước khi gắn tài liệu hoặc sinh QR.

```mermaid
flowchart TD
    H[Hồ sơ có ID] --> Q[Xem hoặc tải QR hồ sơ]
    H --> U[Tải tài liệu lên]
    H --> G[Sinh tài liệu trong hồ sơ hoặc chọn kết quả AI]
    U --> F[Lưu phiên bản nguồn vào hồ sơ]
    G --> F
    F --> P[Tự tạo PDF có QR theo địa chỉ lúc khởi tạo]
    P -->|Thành công| V[Xem trước / tải / in]
    P -->|Lỗi hoặc chưa hỗ trợ| R[Giữ nguồn, hiện lý do và thử lại]
    V --> S[Quét QR]
    S --> A[Đăng nhập và kiểm tra quyền]
    A --> H
```

Trong chi tiết hồ sơ, thêm khu **Tài liệu**: tên, người thêm, thời điểm, phiên bản, nhãn bổ sung sau hoàn thành nếu có, trạng thái “Đang tạo bản in / Sẵn sàng / Chưa tạo được”. Mỗi dòng có **Xem bản in**, **Tải bản in có QR**, **Tải bản gốc**, **Thử lại** khi lỗi; thao tác thêm/thay/gỡ chỉ hiện theo quyền. Xem trước nhiều trang và in dùng chính byte PDF đã tạo. “In” mở hộp thoại máy in, không tự gửi lệnh tới máy in vật lý.

QR độc lập thu gọn trên hồ sơ, có sao chép liên kết và tải PNG như tài sản. Với localhost, nhắc điện thoại khác không mở được; thử điện thoại bằng địa chỉ LAN hoặc tên miền truy cập được. Không thêm trang setting, tự dò IP hoặc dịch vụ rút gọn link.

### A.3. Ai được làm gì — đề xuất

Mọi thao tác cần phiên hợp lệ, cùng công ty và quyền đọc đúng hồ sơ. Quyền thư viện DOCUMENTS không thay quyền WORKFLOW.

| Người dùng/trạng thái | Thao tác |
| --- | --- |
| Người đọc hồ sơ hợp lệ | Xem danh sách/phiên bản, tải nguồn, xem/tải/in PDF và QR; yêu cầu tạo lại bản in theo địa chỉ đang mở. Không sửa nguồn. |
| Người lập có CREATE và nhân sự ACTIVE, hồ sơ DRAFT | Thêm nguồn, tạo phiên bản thay thế, gỡ mềm tệp mình thêm. |
| Người được giao bước PENDING, đủ APPROVE hoặc EXECUTE tương ứng | Thêm bằng chứng hoặc phiên bản bổ sung trong lượt đang xử lý; không ghi đè byte của bản trước. Người lập được giao lượt trả bổ sung áp dụng cùng điều kiện. |
| Người lập có CREATE và nhân sự ACTIVE, hồ sơ COMPLETED | Chỉ thêm chứng từ hậu kiểm; không thay/gỡ tài liệu trước đó. |
| Người điều phối có MANAGE | Xem toàn công ty, gỡ mềm tài liệu nhầm với lý do; vẫn giữ tệp và lịch sử. Không thay nội dung hoặc duyệt thay. |
| Hồ sơ có bước BLOCKED, hoặc hồ sơ REJECTED/CANCELLED | Chỉ đọc/xuất với người có quyền; điều phối vẫn có thể gỡ nhầm có lý do. Không thêm nội dung cho đến khi có luồng nghiệp vụ phù hợp. BLOCKED là trạng thái bước, không thêm trạng thái hồ sơ mới. |

Gửi/duyệt/chuyển bước ghi danh sách ID phiên bản tài liệu đang hiệu lực tại thời điểm quyết định. Tệp bổ sung về sau không trở thành tài liệu đã được duyệt trước đó. Tài liệu gỡ vẫn tra được metadata và lịch sử; bản nguồn giữ để điều phối đối chiếu, người xem thường không tải tệp đã gỡ. QR chỉ dẫn tới hồ sơ, không chứng minh chữ ký, tính xác thực hoặc tình trạng được duyệt của một bản giấy.

### A.4. Định dạng, bố trí và phạm vi

| Nguồn | Bản in có QR đề xuất |
| --- | --- |
| PDF thường, PDF scan | Dùng trang nguồn, giữ khổ/hướng trang; thu nhỏ đồng tỷ lệ vào vùng phía trên để dành chân trang 38 mm. Không tự đoán vùng trắng rồi đè QR. |
| DOCX/XLSX tải lên hoặc kết quả AI | Xuất PDF bằng công cụ hiện có rồi xử lý như PDF nguồn; giữ file chỉnh sửa được. Excel dùng vùng in của nguồn, không tự chọn bỏ sheet. |
| PNG/JPEG | Đặt ảnh vừa trang A4 theo chiều phù hợp, giữ tỷ lệ, có chân trang dành cho QR. |
| Mẫu do bộ sinh của workflow kiểm soát | Dành sẵn chân trang 38 mm và chèn QR đúng một lần; chỉ bỏ bước thu nhỏ khi bộ sinh đánh dấu đã chừa vùng, không tin cờ từ tệp tải lên. |
| PDF ký số, mã hóa, có form/annotation chưa thể bảo toàn khi xuất | Lưu nguồn và cho tải theo quyền; bản đầu báo chưa hỗ trợ tự chèn. Người dùng có thể cung cấp bản PDF phẳng để tạo bản in riêng; không sửa nguồn đã ký hoặc hứa giữ hiệu lực chữ ký trên bản đổi nội dung. |

Đề xuất giới hạn đầu: mỗi nguồn tối đa 10 MiB, 100 trang sau chuyển đổi; kết quả tối đa 25 MiB. Kiểm tra tính đọc được ở bản thu nhỏ; tệp bất thường hoặc vượt giới hạn giữ thông báo rõ, không trả bản thiếu trang. Với bản nhỏ hơn vùng in cần thiết, từ chối xuất thay vì cắt nội dung. Giới hạn được quản lý một nơi trong mã khi triển khai, không nhân bản cấu hình rải rác.

Phạm vi QR chân trang là tra cứu hồ sơ quy trình. Ô ký trong phiếu Word/PDF của ERP dùng QR riêng theo [cấu hình ký tại từng bước](WORKFLOW-CHECKLIST.md#đề-nghị-thanh-toán-có-bốn-ô-xác-nhận-bằng-qr-nhân-sự). Sửa file DOCX/XLSX gốc tải lên, chữ ký số bằng chứng thư, OCR xác thực chứng từ và in hàng loạt thuộc phạm vi khác.

### A.5. Tiêu chí nghiệm thu

| Mã | Kết quả quan sát được |
| --- | --- |
| QR-01 | Local, LAN và VPS tạo QR theo đúng địa chỉ trang đang mở, không cần env; tài sản vẫn hoạt động như trước. |
| QR-02 | Quét tới đúng hồ sơ, giữ đích qua đăng nhập/đổi mật khẩu; thiếu quyền hoặc khác công ty không đọc được hồ sơ/tệp. |
| QR-03 | Tải lên và gắn tài liệu sinh đều có nguồn bất biến, phiên bản và bản in tự tạo; reload vẫn thấy trạng thái thực. |
| QR-04 | Mọi trang hỗ trợ có QR góc dưới phải, quét được, không cắt/che nội dung; xem trước và bản in giống nhau. |
| QR-05 | Quyền thêm/thay/gỡ, snapshot tài liệu theo lượt duyệt và chứng từ sau hoàn thành đúng A.3; bản cũ tra được. |
| QR-06 | Thử lại/nhấp đôi không tạo phiên bản thừa hoặc chèn hai QR; đổi địa chỉ tạo bản xuất đúng địa chỉ mới, giữ bản cũ. |
| QR-07 | Tệp lỗi/vượt giới hạn/không hỗ trợ, mất quyền, worker dừng hoặc thiếu LibreOffice có thông báo và cách thử lại; không mất nguồn. |
| QR-08 | Thông báo đúng người, đúng hồ sơ, không lặp; tệp AI riêng chỉ chia sẻ khi chủ tệp chủ động gắn. |
| QR-09 | Khôi phục DB cùng kho nguồn/bản xuất đúng liên kết; migration không đổi mẫu, trạng thái hoặc hồ sơ cũ. |

## B. Thiết kế kỹ thuật

### B.1. Hiện trạng và tái sử dụng

- **Xem và in phiếu đã phát hành.** Route `/api/workflows/[id]/output/preview` kiểm tra quyền và trạng thái như lượt tải Word, kể cả khi đã có bản PDF. Lần xem đầu chuyển chính DOCX của hồ sơ sang PDF bằng LibreOffice trên máy chủ. QR trong bản Word đi theo bản in. Trả `application/pdf` dạng `inline`, với `Cache-Control: private, no-store`. Máy chủ lưu bản dẫn xuất riêng theo công ty, ID hồ sơ và SHA-256 của tệp Word. Các lượt xem đồng thời cùng phiếu trong một tiến trình dùng chung lần chuyển đổi. Nếu chuyển đổi lỗi, người dùng có thể tải lại để thử hoặc lấy bản Word ở hồ sơ.

- **Phiếu Word đã triển khai.** Kho riêng theo công ty giữ bản sao nguồn cố định, mã tài liệu và phiên bản nguồn (nếu có), dung lượng, SHA-256 và ngày sao chép. Tải mẫu cần quyền xem Quy trình. Tải phiếu cần cùng phạm vi quyền với trang chi tiết và trạng thái `COMPLETED`.
- Server sinh phiếu sau khi giao dịch hoàn tất, dùng phiên bản mẫu quy trình và lịch sử quyết định đã lưu. Dấu thời gian xuất thuộc lần lập phiếu. Phần chân trang hiển thị QR về hồ sơ khi địa chỉ trang ERP khớp với host của yêu cầu. Khi thiếu địa chỉ ERP xác thực được, người dùng có thể mở lại phiếu từ hồ sơ. Với phiếu cũ hoặc khi đổi origin, ERP tạo bản dùng để in từ nội dung đã lưu và cập nhật chân trang. Nếu ghi tệp thất bại, người dùng vẫn giữ kết quả duyệt và có thể tạo lại qua nút tải.
- Tệp nguồn và kết quả được công bố nguyên tử trên ổ đĩa riêng theo công ty và ID hồ sơ. Khi triển khai hoặc khôi phục, quản trị viên sao lưu kho cùng PostgreSQL. Lệnh chép mẫu và đường dẫn lưu tại [Kiến trúc hệ thống](../ARCHITECTURE.md#thư-viện-chung). Phạm vi bảng nguồn và dự kiến cho phiên bản, hàng đợi nằm ở B.3.

- Đã đọc `AssetQrCard.tsx`: `new URL(assetPath(id), window.location.origin)` và `qrcode`; không lưu ảnh QR vào DB. Giữ nguyên hành vi tài sản, dùng lại thư viện/cách tạo URL cho workflow.
- Đã có `/workflows/[id]`, `ho_so_quy_trinh.id`/`ma`, phạm vi đọc tại `workflow-access.ts`, lịch sử và chuông chung. Route workflow hiện redirect `/login` khi thiếu phiên; cần bổ sung đích trở lại và kiểm tra bộ lọc redirect an toàn, không coi có route là đã đạt QR-02.
- Có `pdf-lib`, `qrcode`, bộ xuất LibreOffice và worker tài liệu AI. Dùng lại xử lý byte/chuyển đổi; không gọi AI để vẽ QR hoặc cấp quyền nguồn qua quyền công cụ chat.
- Kho tài liệu chung lưu riêng tư theo khóa UUID; dùng lại mẫu lưu trữ/kiểm tra nội dung. Tệp workflow có metadata và quyền riêng, không đưa bản của hồ sơ vào thư viện chung toàn công ty.

### B.2. Origin và đích QR

1. Giao diện lấy `window.location.origin`; máy chủ tự dựng đường dẫn từ ID hồ sơ đã kiểm tra quyền. Không nhận nguyên URL đích tùy ý do client gửi.
2. Action xuất kiểm tra origin HTTP/HTTPS hợp lệ, không userinfo/path/query/hash; đối chiếu với origin request và host công khai của request. Qua reverse proxy, chỉ dùng host/protocol do proxy triển khai tin cậy ghi đè; không tin chuỗi forwarded tùy ý. Kiểm chứng cấu hình proxy trong môi trường đích, không thêm biến base URL.
3. Chốt `dia_chi_goc` và `url_ho_so` vào bản xuất cùng source ID/hash, phiên bản bộ xuất và bố trí. Worker chỉ mã hóa chuỗi này, không gọi HTTP tới URL QR, không dùng `localhost` nội bộ để đoán địa chỉ.
4. Retry cùng bản xuất giữ origin ban đầu. Khi người dùng mở bằng địa chỉ khác và yêu cầu bản in, khóa tìm bản xuất gồm origin nên tạo bản mới; không trả nhầm PDF cache của môi trường khác. Hiển thị địa chỉ đích trong phần xem trước QR khi cần đối chiếu.
5. Luồng sinh tệp trực tiếp giữ origin từ yêu cầu bắt đầu sinh; gắn kết quả AI có sẵn dùng origin lúc gắn vào hồ sơ. Tác vụ tương lai không có request/origin phải đợi ngữ cảnh xuất, không âm thầm thêm fallback env.

### B.3. Thiết kế DB cần giữ

**Bản triển khai.** Bảng `quy_trinh.tep_quy_trinh` lưu nguồn đã tải lên theo công ty, hồ sơ, tài khoản, bước (nếu có) và phiên bản của hồ sơ hoặc bước lúc gắn. Mỗi lần thêm có khóa chống lặp theo hồ sơ, tên gốc, MIME, kích thước, SHA-256 và khóa tệp. Bản nguồn và bản PDF có QR ở kho riêng theo công ty. Khóa lưu bản in phụ thuộc nguồn, địa chỉ hồ sơ và phiên bản bố trí. Máy chủ tạo bản in ngay sau khi lưu nguồn, thử lại lúc mở nếu lần đầu lỗi và kiểm tra quyền mỗi lần tải. Người lập có CREATE được thêm vào hồ sơ nháp của mình. Ở bước đang chờ, chỉ người được giao có quyền xử lý mới được thêm tệp vào lượt đó. Việc đính kèm ghi audit và phản hồi trực tiếp trên form, không phát sinh lượt giao việc hay chuông mới.

**Thiết kế mở rộng** dưới đây dành cho thay phiên bản, hậu kiểm và hàng đợi nếu có nhu cầu. Chỉ bảng nguồn và các cột nêu trên đã có trong migration.

```mermaid
erDiagram
    ho_so_quy_trinh ||--o{ tep_quy_trinh : "có phiên bản nguồn"
    tep_quy_trinh o|--o| tep_quy_trinh : "thay phiên bản trước"
    tep_quy_trinh ||--o{ ban_in_quy_trinh : "xuất theo origin"
    tai_khoan ||--o{ tep_quy_trinh : "thêm nguồn"
    tai_khoan ||--o{ ban_in_quy_trinh : "yêu cầu xuất"
    ho_so_quy_trinh ||--o{ lich_su_quy_trinh : "sự kiện có sẵn"
    lich_su_quy_trinh ||--o{ thong_bao_cong_viec : "chuông dùng lại"
```

`tep_quy_trinh` là bảng nguồn đã có. `ban_in_quy_trinh` là bảng hàng đợi dự kiến. Những bảng khác trong sơ đồ được dùng lại. Snapshot ID tệp trong JSON lịch sử là dữ liệu truy nguyên, **không phải FK**; nguồn AI cũng được tham chiếu qua metadata truy nguyên, không dùng để tải thay cho quyền nguồn.

| Bảng | Trường/nhóm dự kiến và ràng buộc |
| --- | --- |
| `tep_quy_trinh` | `ho_so_quy_trinh_id`, `tai_khoan_tao_id`, `tep_truoc_id` nullable; `ten`, `ten_tep_goc`, `mime`, `dung_luong`, `sha256`, `khoa_luu_tru`; `nguon` UPLOAD/GENERATED/AI, `thong_tin_nguon` JSONB tối thiểu; `buoc_xu_ly_quy_trinh_id` nullable, `bo_sung_sau_hoan_thanh`; `ma_yeu_cau`; `go_luc`, `tai_khoan_go_id`, `ly_do_go` nullable cùng nhau. |
| `ban_in_quy_trinh` | `tep_quy_trinh_id`, `ho_so_quy_trinh_id`, `tai_khoan_yeu_cau_id`; `dia_chi_goc`, `url_ho_so`, `phien_ban_bo_xuat`, `bo_tri` JSONB, `khoa_xuat` hash định danh; `trang_thai` QUEUED/PROCESSING/READY/FAILED/UNSUPPORTED; `lease_token`, `lease_den`, `so_lan_thu`; kết quả `khoa_luu_tru`, `sha256`, `dung_luong`, `so_trang`, `hoan_thanh_luc`; mã lỗi và thông điệp an toàn. |

- FK tài khoản/hồ sơ/bước/nguồn gồm `company_id`; liên kết phiên bản trước còn gồm hồ sơ. Một bản cũ có tối đa một bản thay thế trực tiếp (unique trên `tep_truoc_id` khác null), không vòng lặp hoặc trỏ tương lai. Thêm phiên bản dùng khóa hàng và expected ID hiện hành; hai người thay cùng lúc có một người nhận xung đột.
- Unique nguồn `(company_id, tai_khoan_tao_id, ma_yeu_cau)` chống upload lặp; gửi cùng khóa khác nội dung bị từ chối. `khoa_xuat` bao gồm source ID/hash, origin chuẩn hóa, bố trí và phiên bản bộ xuất; unique `(company_id, tai_khoan_yeu_cau_id, khoa_xuat)` để retry/reload không nhân bản và thông báo đúng người yêu cầu.
- CHECK dung lượng/trạng thái/metadata kết quả: READY mới có đủ khóa tệp, hash và số trang; lease chỉ dùng PROCESSING. Nguồn byte/hash, quan hệ hồ sơ/công ty và origin của một bản xuất không sửa sau tạo; bản mới cần hàng mới. Không xóa cứng nguồn/phiên bản/lịch sử trong UI.
- Index danh sách nguồn theo hồ sơ/công ty/thời điểm, hàng xuất theo nguồn/người yêu cầu, hàng đợi theo trạng thái/lease. Không lưu ảnh QR riêng hoặc nội dung file vào JSONB.
- Khi tích hợp nhánh song song, snapshot/bằng chứng tại bước phải giữ `stepId`, `nhanh_song_song_id` và lượt nhóm tương ứng; không suy nhánh từ bước hiện tại đầu tiên của hồ sơ. Nguồn thiết kế nhánh tại [plan workflow](WORKFLOW-CHECKLIST.md#nhánh-song-song-và-chờ-đủ-nhánh--triển-khai-30112026); bản hiện tại giữ ID và phiên bản bước khi thêm tệp. Snapshot các tài liệu tại lúc duyệt thuộc phần mở rộng.
- Dùng lại `lich_su_quy_trinh`: bổ sung loại sự kiện thêm/thay/gỡ tệp và bản in hoàn tất/thất bại; metadata chỉ có ID/nhãn/hash/phiên bản cần truy nguyên. Khi chuyển bước lưu danh sách phiên bản hiệu lực trong metadata sự kiện hiện có, không thay cấu trúc đồ thị.
- Dùng lại `thong_bao_cong_viec` với FK lịch sử workflow và unique sự kiện/người nhận hiện có; thêm loại hiển thị cho tài liệu. Rà trigger CHECK/enum, truy vấn lịch sử, dựng tiến trình và đếm dashboard để sự kiện tệp không bị hiểu là chuyển bước hay cấp quyền xem qua lịch sử.

### B.4. Tệp, quyền và giao dịch

Server Action thêm nguồn qua Prisma. Route `/api/workflows/[id]/attachments/[fileId]` mặc định mở bản PDF có QR. Dùng `?download=1` để tải PDF hoặc `?original=1` để lấy nguồn. Mọi lần xem trước/tải kiểm tra phiên, công ty, phạm vi hồ sơ và trạng thái gỡ; cache private/no-store, tên file và Content-Disposition an toàn. Không tạo URL tải công khai. Chia sẻ liên kết hồ sơ không cấp quyền; chia sẻ bản tải ra ngoài hệ thống không thuộc kiểm soát truy cập của ERP.

Tải lên: kiểm tra quyền A.3 và loại/dung lượng thực → ghi nguồn tạm theo UUID → transaction khóa công ty/quyền/hồ sơ, kiểm lại actor/trạng thái/phiên bản → tạo nguồn + lịch sử + hàng xuất QUEUED + thông báo liên quan → commit → xử lý xuất. File rollback dọn sau khi xác định commit; trường hợp kết quả commit chưa rõ phải tra mã yêu cầu trước khi xóa. Không giữ transaction lúc chuyển đổi/chèn QR.

Nguồn AI: chỉ chủ tệp đang có quyền đọc nguồn và quyền thêm tài liệu hồ sơ được gắn; sao chép byte vào kho workflow, lưu metadata truy nguyên tối thiểu. Người xem workflow không nhận quyền đọc hội thoại hoặc nguồn AI khác. Tạo từ thư viện kiểm tra quyền lấy mẫu trước, lưu bản kết quả riêng; không sửa mẫu thư viện. Giao diện gắn tệp phải cho biết tài liệu sẽ được chia sẻ với người có quyền xem hồ sơ.

Gửi/duyệt và thêm/thay/gỡ tài liệu dùng chung thứ tự khóa hồ sơ, snapshot phiên bản và lịch sử trong transaction. Nếu bước đã chuyển trước khi upload commit thì từ chối thêm dưới lượt cũ, giữ bản nhập cho người dùng xử lý. Gỡ nguồn đánh dấu mềm, chặn xuất/tải thường và hủy hiệu lực hàng xuất chưa chạy; kết quả đang chạy chỉ công bố nếu nguồn vẫn hợp lệ. Download đọc lại quyền, không dựa vào quyền lúc tạo PDF.

### B.5. Bộ xuất và khôi phục

Kho dự kiến `var/workflow-documents/` ngoài public/Git, có vùng nguồn và dẫn xuất theo UUID; ổ bền vững trên VPS. Dùng lại tiện ích kiểm tra tệp và chuyển đổi, worker riêng cho tác vụ workflow; không dùng bản ghi công việc AI làm hàng đợi nghiệp vụ. Một bộ xuất nhận nguồn, URL và bố trí; bản in lại luôn từ nguồn, không lấy PDF đã đóng QR làm đầu vào nội bộ.

Đề xuất worker nhận hàng QUEUED bằng khóa/CAS, PROCESSING có lease 180 giây, heartbeat 30 giây; giới hạn 120 giây/lượt và ban đầu một lượt chuyển đổi đồng thời mỗi tiến trình. Kiểm soát nhận việc từ DB giữa nhiều tiến trình; khi mở rộng cần giới hạn tổng tài nguyên theo môi trường. Hết lease được thử lại tối đa hai lần tự động, sau đó FAILED để người dùng thử lại. Worker cũ chỉ commit kết quả nếu lease token còn đúng. Không chạy tác vụ “fire-and-forget” trong request Next.js rồi coi là bền vững; triển khai tiến trình worker được giám sát trên local/VPS trước khi công bố tự xuất.

Đọc/sửa PDF có giới hạn bộ nhớ và số trang; chuẩn hóa CropBox/MediaBox/hướng xoay trước đặt nội dung. Chân trang trắng 38 mm dành riêng, QR đen/trắng có quiet zone tối thiểu 4 module; 22 mm là kích thước đề xuất phải đạt kiểm tra giải mã với URL dài trong giới hạn. Không tự thu nhỏ QR để vừa nếu mất khả năng quét. Giới hạn URL QR 512 ký tự, báo rõ khi vượt. QR tải riêng và QR trong PDF mã hóa cùng chuỗi URL đã chốt.

PDF chặn ký số/mã hóa/form chưa hỗ trợ trước xử lý; không bỏ qua chữ ký hoặc quyền mã hóa để tạo kết quả. LibreOffice không chạy macro, cập nhật liên kết ngoài hoặc truy cập mạng khi chuyển đổi; dùng môi trường tối thiểu, thư mục tạm riêng, timeout và dọn tệp. Trên VPS phải kiểm chứng cô lập mạng tiến trình; mã hiện có mới thấy nhánh chặn mạng bằng sandbox trên macOS, không coi đã bảo đảm Linux.

Đề xuất thông báo: thêm/thay tệp trong hồ sơ đang chạy báo người đang được giao đủ quyền (không báo trùng người vừa thao tác); bổ sung sau hoàn thành hoặc điều phối gỡ báo người lập nếu là người khác. Bản in READY/FAILED/UNSUPPORTED báo tài khoản yêu cầu một lần mỗi lần thử kết thúc, mở `/workflows/{id}?document={fileId}&print={printId}` theo quyền; nội dung lỗi không lộ đường dẫn vật lý. Cùng sự kiện cập nhật trạng thái/lịch sử/thông báo trong transaction, retry cũ không gửi lặp. Nháp riêng chỉ phản hồi tại màn hình cho thay đổi tệp, không phát thông báo thêm tệp cho người khác.

Sao lưu DB và kho nguồn/dẫn xuất cùng mốc; diễn tập khôi phục trước pilot. Công cụ đối soát chỉ đọc liệt kê thiếu/thừa theo khóa; chỉ dọn nguồn tạm mồ côi sau đối chiếu không còn request/lease đang chạy. Không tự dọn bản nguồn đã gỡ hoặc bản in đã công bố. Khi khôi phục sang môi trường khác, giữ lịch sử URL cũ và tạo bản xuất mới theo request mới.

### B.6. Thứ tự triển khai và kiểm chứng

**Mặc định QR góc dưới bên phải, kiểm tra ngày 03/12/2026**

- [x] Schema đã được áp dụng trên bản khôi phục PostgreSQL riêng trước khi áp dụng ở local. Có bản sao lưu trước thay đổi trong `outputs/workflow-document-qr/`. Đối chiếu schema trên bản khôi phục cho kết quả rỗng. Local giữ đủ 9 hồ sơ, 19 bước và 73 sự kiện cũ.
- [x] Đã giải mã QR ở góc dưới bên phải cả hai trang của phiếu QT-00000629 chuyển từ Word qua LibreOffice. Mẫu thiếu chân trang được bổ sung tự động. Với phiếu cũ, tạo bản đã cập nhật chân trang cho địa chỉ đang truy cập từ byte lưu trữ.
- [x] Kiểm tra PDF với bốn hướng xoay, vùng cắt và trang trắng. Đã tạo bản in từ DOCX, XLSX nhiều trang, PNG và JPEG trên macOS. Kiểm thử PostgreSQL xác nhận nguồn khớp byte, tệp gửi lại cùng yêu cầu chỉ lưu một lần và các QR theo hai origin giải mã đúng. Tệp không xuất được vẫn tải được bản gốc sau khi đã lưu thành công.
- [x] Kiểm thử Chrome trên DB riêng cho hồ sơ nháp và bước đang xử lý. Đính kèm PDF hai trang, mở và tải bản có QR, tải đúng bản gốc, chuyển bước và từ chối đọc ngoài công ty. Thử trên VPS và in ra giấy còn chờ môi trường thực tế.

| Đợt | Công việc | Tiêu chí |
| --- | --- | --- |
| 1 | QR độc lập trên hồ sơ theo origin, nối returnTo qua login/đổi mật khẩu | QR-01–02; chưa cần bảng tệp |
| 2 | Migration bổ sung, nguồn riêng tư, phiên bản/quyền, snapshot tài liệu từng lượt | QR-03, QR-05, QR-09 |
| 3 | Worker + PDF tải lên → PDF có QR, xem trước/tải/in, retry và chuông | QR-03–04, QR-06–08 |
| 4 | Nối tài liệu sinh/AI và chuyển DOCX/XLSX/ảnh qua cùng bộ xuất | QR-03–04, QR-07–08 |
| 5 | Pilot taxi đầy đủ trên local/LAN/VPS và diễn tập khôi phục | Tất cả QR-01–09 |

- [x] Đọc mã/rule hiện hành và nguồn chính thức; ghi nguyên tắc chủ động đề xuất kỹ thuật phù hợp hơn vào AGENTS.md theo yêu cầu.
- [x] Ghi quyết định origin vào rule workflow, bỏ phương án setting/env; hoàn thiện đặc tả A, thiết kế B, quyền, dữ liệu, thông báo và thứ tự triển khai. Các lựa chọn chưa được chốt riêng được ghi là đề xuất, không đánh dấu tính năng đã làm.
- [x] Kiểm tra bố cục A/B, bốn liên kết/anchor nội bộ của plan, chín mã tiêu chí nghiệm thu, tham chiếu từ router/rule/plan tổng và loại bỏ đề xuất base URL cũ; `git diff --check` các tài liệu đã theo dõi đạt. Không chạy kiểm thử ứng dụng vì chỉ sửa tài liệu.
- [ ] Khi triển khai VPS, kiểm tra giới hạn upload của reverse proxy với giới hạn ứng dụng và bộ chuyển đổi Office trong môi trường Linux.
- [ ] QR-01–02: kiểm thử giải mã URL với localhost/cổng, IP LAN và HTTPS; E2E giữ đích qua login/đổi mật khẩu, chặn redirect ngoài, khác công ty, thu hồi quyền; hồi quy QR tài sản.
- [ ] QR-03/05/08: tích hợp PostgreSQL cho ma trận A.3, tệp AI của người khác, phiên bản đồng thời, upload trùng, gỡ và chuyển bước tranh chấp, snapshot trước/sau duyệt; thử hóa đơn bổ sung sau khi taxi hoàn thành.
- [ ] QR-04/07: bộ mẫu PDF scan/chữ, dọc/ngang/xoay, nhiều trang/khổ, nội dung sát mép, DOCX dài, XLSX nhiều sheet/vùng in, ảnh, ký số/mã hóa/form và tệp quá giới hạn. Render xem từng trang, giải mã QR, so nội dung trước/sau; bản không hỗ trợ phải hiện lý do, không mất gốc.
- [x] Đã sao chép đúng `Phieu-ho-so-quy-trinh.docx` từ Tài liệu chung. Mẫu đã tải từ kho riêng khớp từng byte với nguồn (59.499 byte). Chrome tải [phiếu của QT-00000627](../../outputs/workflow-output-review/Phieu-QT-00000627.docx) hai lần với nội dung giống nhau. Đã mở và kiểm tra cả hai trang, năm mốc xử lý, ghi chú báo giá và kết quả cuối. QR trên từng trang đọc đúng địa chỉ hồ sơ local.
- [x] Kiểm thử PostgreSQL trên DB riêng xác nhận hồ sơ mới dạng sơ đồ và tuần tự đều có phiếu ngay khi hoàn tất. Người ngoài hồ sơ, khác công ty và khách chưa đăng nhập không tải được. Hồ sơ chưa xong chưa có phiếu. Giả lập lỗi ổ đĩa giữ nguyên kết quả duyệt, hai lần tải đồng thời sau khi phục hồi trả về cùng một tệp. Ba kiểm thử đơn vị kiểm tra dữ liệu Word và ghi kho đồng thời.
- [x] Trên Chrome, bấm **Xem và in phiếu** ở hồ sơ QT-00000629 mở PDF trong thẻ mới và nút máy in phát lệnh in. PDF có hai trang A4 với QR trên từng trang mở đúng hồ sơ. Kiểm thử tích hợp xác nhận mã hồ sơ, ghi chú, quyền khi đọc bản lưu đệm và tệp Word khớp từng byte sau khi xem. Chưa in ra giấy.
- [ ] QR-06–08: retry, worker chết/lease hết, hai worker nhận cùng lượt, mất quyền lúc xuất, đổi origin trong khi chạy, disk full/thiếu LibreOffice, Linux chặn mạng; chuông đúng người/đích và không lặp.
- [ ] QR-09: backup trước migration, thử trên DB riêng/khôi phục; so số lượng/trạng thái hồ sơ cũ, FK/trigger/schema diff; bổ sung từ điển DB và hướng dẫn worker/kho tệp vào ARCHITECTURE khi triển khai thật. Không reset hoặc xóa dữ liệu để thử.
- [ ] TypeScript/lint/build phần thay đổi, tích hợp/E2E tương ứng; xem mobile/desktop, trạng thái trống/lỗi, bàn phím và bản in. Thử camera/máy in vật lý, ghi rõ giới hạn nếu chưa có thiết bị. Chỉ nghiệm thu sau bằng chứng thực tế.

Thử trên VPS và máy in vật lý còn chờ môi trường triển khai.
