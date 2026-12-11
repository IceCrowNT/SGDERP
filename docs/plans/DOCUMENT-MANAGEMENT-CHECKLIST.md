# Thư viện tài liệu

Cập nhật **01/12/2026**. Thư viện có ba khu vực, cây thư mục và mở Word/Excel bằng Office trên máy chủ ERP. Người phụ trách tự cấp quyền và đăng các biểu mẫu chính thức đầu tiên. [Rule phân hệ](../../.agents/rules/DOCUMENT-MANAGEMENT-RULES.md) · [Đặc tả](#a-đặc-tả-yêu-cầu) · [Kỹ thuật](#b-thiết-kế-kỹ-thuật)

## A. Đặc tả yêu cầu

### A.1. Kho biểu mẫu chung

Từ **Tài sản & vật tư → Tài liệu → Dùng chung**, nhân viên tìm biểu mẫu theo tên rồi tải bản gốc về sử dụng. Ví dụ, người quản lý đăng “Phiếu đề nghị thanh toán”, “Đơn xin nghỉ” hoặc “Đề nghị văn phòng phẩm”. Mọi người được cấp quyền trong cùng công ty dùng chung bản đã đăng. Thư viện chấp nhận cả tài liệu hướng dẫn.

| Mã | Tác vụ | Kết quả người dùng thấy |
| --- | --- | --- |
| TL-01 | Mở thư viện | Có card và số tài liệu hiện có kể cả khi chỉ có quyền Tài liệu. Có thể vào trực tiếp `/documents`. |
| TL-02 | Đăng một tệp | Tên lấy từ tên tệp, người đăng có thể sửa tên hiển thị. Hỗ trợ DOCX, XLSX, PDF, PNG, JPEG đến 10 MiB. |
| TL-03 | Tìm theo tên | Danh sách mới nhất trước, phân trang theo 20 mục. Bảng có tên, người đăng, ngày đăng và nút tải. |
| TL-04 | Mở hoặc tải biểu mẫu | Bấm tên Word/Excel để mở trong ERP. Nút tải trả bản đã lưu mới nhất với tên tệp hiện hành. |
| TL-05 | Gỡ mẫu | Người quản lý xác nhận trước khi gỡ. Mẫu biến mất khỏi kết quả và liên kết cũ ngừng tải được. |
| TL-06 | Xem lịch sử Word/Excel | Nút **Lịch sử** cạnh **Tải xuống** hiện các lần lưu mới nhất trước và bản tải lên ban đầu, kèm thời điểm và tên tài khoản. Chọn một bản để mở trong thẻ mới ở chế độ chỉ đọc. |
| TL-07 | Tìm lại tài liệu đã gỡ | Trong từng khu vực, người có quyền gỡ được tìm theo tên, xem thư mục cũ, người và thời điểm gỡ. Mở bản đã lưu gần nhất, xem lịch sử Word/Excel ở chế độ chỉ đọc, hoặc khôi phục về thư mục cũ với cùng đường dẫn. |
| TL-09 | Đổi tên | Chọn **⋯ → Đổi tên** ở dòng tài liệu. Giữ đuôi tệp, đường dẫn và lịch sử. Tên mới xuất hiện khi mở lại hoặc tải về. |
| TL-10 | Tạo bản sao | Chọn tên, khu vực và thư mục đích. Bản sao dùng bản lưu mới nhất, có lịch sử riêng, người được xem do khu vực đích quyết định. |

### A.2. Quyền đối với khu vực Dùng chung

| Quyền trong vai trò | Xem, tìm, tải | Đăng, gỡ |
| --- | --- | --- |
| Tài liệu chung · Xem | Có | Không |
| Tài liệu chung · Quản lý | Có | Có |
| Chưa cấp | Không | Không |

**Quyết định ngày 28/11:** người phụ trách tự cấp cả hai quyền tại **Vai trò và phân quyền**. Quyền độc lập với quyền tài sản và vật tư. Việc đăng hoặc gỡ được phản hồi ngay cho người thao tác. Thư viện phục vụ tra cứu theo nhu cầu, chưa có người nhận cần xử lý hay sự kiện phải báo qua chuông.

Tham chiếu nghiệp vụ: SharePoint yêu cầu quyền đóng góp để tải tệp lên thư viện. Duyệt nội dung và quản lý phiên bản là các tùy chọn cấu hình. Sao Đỏ chọn một thư viện với hai mức quyền để có thể đăng và dùng mẫu ngay. Đổi lại, hai tệp trùng tên có thể cùng tồn tại, người quản lý gỡ mẫu cũ khi cần. [Microsoft Support — Upload files and folders to a library](https://support.microsoft.com/en-us/sharepoint/documents-and-library/upload-files-and-folders-to-a-library)

### A.3. Phòng ban, cá nhân và thư mục

| Khu vực | Người thấy | Tạo thư mục, đăng, chuyển và sửa Word/Excel | Gỡ tài liệu |
| --- | --- | --- | --- |
| Dùng chung | Tài khoản có quyền Tài liệu trong công ty | Quản lý tài liệu | Quản lý tài liệu |
| Phòng ban | Tài khoản có quyền Tài liệu thuộc phòng hiện tại | Quyền Xem kèm Cộng tác tài liệu phòng, hoặc Quản lý tài liệu | Quản lý tài liệu trong phòng hiện tại |
| Cá nhân | Chủ tài khoản có quyền Tài liệu | Chủ tài khoản | Chủ tài khoản |

Mỗi khu vực có thư mục gốc và thư mục con nhiều cấp. Thư mục kế thừa quyền khu vực. Tên duy nhất trong cùng cấp, không phân biệt chữ hoa/thường. Chuyển tệp giữa các thư mục cùng khu vực giữ nguyên liên kết. Khi chuyển phòng, tệp phòng ở lại phòng cũ. Hồ sơ chưa gắn phòng chỉ có Dùng chung và Cá nhân. Chưa có chia sẻ đích danh hoặc quyền riêng cho từng thư mục.

Ba người cùng phòng có thể mở cùng file XLSX trong ERP. Office đồng bộ khi cùng sửa và gửi bản hoàn tất về ERP sau khi người sửa cuối cùng đóng tệp. Nút tải về lấy bản mà ERP đã nhận. Mẫu chung và bản báo cáo làm việc là hai tài liệu độc lập. Việc chốt kỳ thuộc [plan báo cáo tuần](WEEKLY-REPORT-CHECKLIST.md). Trợ lý có thể tạo kỳ báo cáo Excel kế tiếp theo mục bên dưới. Việc điền nội dung nghiệp vụ vào các mẫu khác còn ở giai đoạn sau. Tạo thư mục/chuyển/lưu/khôi phục tệp phản hồi trực tiếp cho người thao tác, chưa có sự kiện giao việc cần thông báo qua chuông.

### Tạo báo cáo tuần từ chat

**TL-08.** Khi người dùng yêu cầu tạo báo cáo phòng tuần sau, trợ lý tìm các tệp Excel trong phòng, xác định kỳ từ bản đã lưu và lập đề xuất. Người dùng có thể chỉ rõ tệp nguồn, ngày đầu kỳ mới hoặc tên tệp muốn dùng. Mặc định dịch kỳ thêm bảy ngày và giữ độ dài kỳ cũ. Với mẫu chưa nhận diện được, người dùng có thể chỉ rõ sheet và ô kỳ hoặc cặp ô từ ngày/đến ngày.

Trong danh sách tệp, **Chọn** gửi đúng tài liệu vào hội thoại. Biểu tượng mở cạnh tên tệp Office mở trong thẻ trình duyệt mới. Nếu đang soạn tin, có tệp đính kèm hoặc đang đọc một lượt cũ, người dùng có thể đổi hay bỏ tệp đã chọn trước khi gửi.

Bảng xem trước cho biết phiên bản nguồn, tên bản mới, thư mục lưu và giá trị ngày trước/sau. Thành viên có quyền ghi xác nhận để tạo một tài liệu độc lập. Người trong phòng mở liên kết của bản mới để cập nhật công việc bằng Excel/ONLYOFFICE. Sự kiện tạo bản sao trả kết quả trực tiếp cho người xác nhận.

## B. Thiết kế kỹ thuật

### B.1. Điểm vào và luồng dữ liệu

Server Component `/documents` đọc phiên từ DB, lọc cùng công ty và chưa xóa trước khi đếm, tìm và phân trang. Hai Server Action `uploadDocument` và `removeDocument` kiểm tra quyền và khu vực hiện tại trước khi ghi trong transaction. Route `GET /media/documents/[id]` kiểm tra lại quyền VIEW, công ty và khu vực khi tải, trả attachment với cache private/no-store. Liên kết thông thường trả 404 cho tệp vắng, đã gỡ hoặc ngoài phạm vi. Chế độ Đã gỡ lọc theo quyền gỡ hiện tại ở cả trang, lịch sử, tệp nguồn Office và route đọc PDF/ảnh.

Đổi tên cập nhật tên hiển thị với đuôi gốc và kiểm tra thời điểm cập nhật để tránh ghi đè thay đổi đồng thời. Giữ tên tệp lúc đăng trong metadata. Tạo bản sao kiểm tra quyền nguồn và đích trên máy chủ, đối chiếu dung lượng và SHA-256 của nội dung, cấp khóa tệp và hồ sơ mới. Mã yêu cầu chống tạo lặp. Nhật ký đổi tên và tạo bản sao cùng giao dịch với thay đổi. Giao diện báo kết quả trực tiếp cho người thao tác.

### B.2. Thiết kế DB cần giữ

`chung.tai_lieu` lưu metadata tài liệu dùng chung của từng công ty. Hai FK tài khoản gồm cả `company_id`. Các khóa UUID lưu trữ và mã lần đăng phục vụ hai mục đích riêng. Bảng có tên hiển thị, tên tệp gốc, MIME xác thực, dung lượng, SHA-256, thời điểm tạo/cập nhật/gỡ. CHECK giới hạn dung lượng và yêu cầu người gỡ đi cùng thời điểm gỡ. Nhật ký chung ghi sự kiện và ID, không chứa nội dung tệp.

```mermaid
erDiagram
  cong_ty ||--o{ khu_vuc_tai_lieu : "có thư viện"
  khu_vuc_tai_lieu ||--o{ thu_muc_tai_lieu : "chứa"
  thu_muc_tai_lieu o|--o{ thu_muc_tai_lieu : "có thư mục con"
  khu_vuc_tai_lieu ||--o{ tai_lieu : "chứa"
  thu_muc_tai_lieu o|--o{ tai_lieu : "lưu"
  tai_lieu ||--o{ phien_ban_tai_lieu : "có bản lưu"
  tai_khoan ||--o{ tai_lieu : "đăng"
  tai_khoan o|--o{ tai_lieu : "gỡ"
```

- `khu_vuc_tai_lieu` phân vùng theo công ty và khóa chung/phòng/tài khoản. FK cùng công ty cùng CHECK ràng buộc chủ sở hữu. Tệp cũ nhận phạm vi chung tại gốc.
- `thu_muc_tai_lieu` liên kết cha–con. FK ghép buộc cha và tệp nằm cùng công ty/khu vực, CHECK thứ tự ID ngăn chu trình. Unique theo cha và tên chuẩn hóa kể cả tại gốc.
- `phien_ban_tai_lieu` giữ các lần Office hoàn tất. Khóa duy nhất trên tài liệu và phiên nguồn ngăn ghi đè/lặp. Bản gốc và từng phiên bản dùng khóa lưu trữ riêng.
- `/documents/[id]` dùng chung cấu hình ONLYOFFICE của ERP. Tài khoản truy cập cùng phiên bản có cùng khóa cộng tác. Token thư viện độc lập với chat và tách mục đích đọc nguồn/ghi kết quả. Callback kiểm tra chữ ký, công ty, phòng, quyền sửa hiện tại và phiên nguồn ở server. Kết quả cập nhật cùng audit trong transaction. Cấu hình Office và khả năng sửa trên điện thoại theo [hướng dẫn triển khai](../../deploy/office/README.md).

### B.3. Lưu tệp và tính nhất quán

- Máy chủ xác thực nội dung theo loại tệp, dùng lại bộ kiểm tra tệp của Công việc, giới hạn dung lượng Office sau giải nén và từ chối macro. Khi đăng hoặc lưu lại XLSX, thư viện chấp nhận phần thiết lập máy in của Excel nếu đúng đường dẫn và kiểu nội dung khai báo trong gói. File riêng có khóa ngẫu nhiên ngoài `public/`, mặc định trong `var/documents/`. Tùy chọn `DOCUMENT_STORAGE_DIR` phải trỏ vào ổ lưu trữ bền vững của môi trường.
- Khóa theo tài khoản và mã yêu cầu trong transaction, unique trên công ty + người đăng + mã yêu cầu. Gửi lặp cùng nội dung trả lại kết quả cũ. Hai lần cố ý đăng cùng tên giữ hai bản riêng. Nếu commit chưa rõ kết quả, đối chiếu khóa trước khi loại bỏ tệp tạm.
- Gỡ mềm theo ID, công ty và phiên bản bản ghi. Khôi phục xóa dấu gỡ trên cùng bản ghi. Thư mục, khóa lưu trữ và liên kết phiên bản được giữ nguyên. Nhật ký đăng/gỡ/khôi phục cùng transaction với thay đổi. Giữ các tệp đã gỡ đến khi có chính sách dọn dữ liệu.
- Sao lưu DB và thư mục lưu tệp cùng mốc nhất quán, ví dụ tạm dừng thao tác đăng/gỡ khi sao lưu. Lệnh `node scripts/check-document-files.cjs` chỉ đọc, liệt kê ID thiếu tệp hoặc khóa trên đĩa chưa có bản ghi. Đối soát lúc không có lượt đăng đang chạy.

Chat lưu đề xuất và biên nhận TL-08 trong metadata của tin trợ lý. Khi duyệt, máy chủ đọc lại nguồn đã lưu, đối chiếu phiên bản và mã băm, kiểm tra quyền ghi cùng thư mục, sau đó ghi tài liệu mới, audit và biên nhận trong một giao dịch. Audit tham chiếu tài liệu và bản nguồn. Khi truy cập lại hội thoại, kiểm tra quyền và phạm vi nguồn hiện hành.

### B.4. Checklist và nghiệm thu

- [x] TL-01–05. Trang, card, quyền trong ma trận, upload, tìm theo tên, phân trang, tải bản gốc và gỡ có xác nhận.
- [x] Sao lưu DB phát triển, khôi phục sang DB thử riêng và chạy migration trên bản sao trước DB phát triển. Migration thêm một bảng và hai quyền, người phụ trách tự cấp tại `/roles`.
- [x] Chrome trên DB thử. Tài khoản chỉ có quyền Tài liệu vào thư viện từ card. Người quản lý bị từ chối khi đăng DOCX sai định dạng, đăng được DOCX hợp lệ, gỡ thành công và có hai sự kiện audit. Người có VIEW tìm trên màn hình hẹp, tải đúng nội dung từng byte và không có nút đăng/gỡ. Tài khoản khác công ty và tài khoản thiếu quyền bị từ chối tải. Link cũ ngừng tải sau khi gỡ.
- [x] Kiểm thử tích hợp trên PostgreSQL xác nhận hai lượt đăng đồng thời cùng yêu cầu chỉ tạo một bản ghi, một tệp và một nhật ký. Gỡ đồng thời chỉ ghi một lần; yêu cầu gửi lại với nội dung khác và tài khoản bị thu quyền đều bị từ chối.
- [x] Phạm vi chung/phòng/cá nhân, thư mục nhiều cấp, mở Word/Excel bằng dịch vụ Office tự lưu trữ.
- [x] Migration đã thử trên bản sao trước DB phát triển, tệp cũ về Dùng chung. Kiểm thử tích hợp trên DB thử xác nhận tạo thư mục hai cấp, chặn trùng tên, chuyển tệp trong khu vực, chặn quản lý khác đọc tệp cá nhân, hai tài khoản mở chung khóa Office. Callback ký hợp lệ lưu đúng byte bản mới nhất, gửi lặp chỉ tạo một phiên bản, kết quả từ phiên cũ khác nội dung bị từ chối.
- [x] Trên bản sao DB và ONLYOFFICE local, ba phiên trình duyệt đăng nhập bằng ba tài khoản thử mở cùng một XLSX, sửa ô rồi đóng ba phiên. ERP nhận một bản chỉnh sửa, tải xuống và đọc lại đúng giá trị mới. UI tạo hai cấp thư mục phòng, chuyển tệp lên cấp cha giữ liên kết. Tài khoản ngoài phòng không tải được tệp hoặc xem nội dung trang chỉnh sửa.
- [x] Kiểm tra bốn bảng báo cáo tuần HCNS. Hai tệp có thiết lập máy in từng bị từ chối nay qua bộ kiểm tra. Trên DB thử, đăng và tải lại báo cáo tuần 23–27/11 được đúng từng byte. Kiểm thử hồi quy bao gồm khai báo kiểu theo đuôi hoặc theo từng phần, từ chối phần nhị phân không phù hợp.
- [x] TL-06. Kiểm thử tích hợp trên DB thử xác nhận bản tải lên và bản đã chỉnh sửa trả đúng nội dung, tài liệu cá nhân được giới hạn theo chủ sở hữu, bản ngoài tài liệu bị từ chối và phiên xem lịch sử chỉ đọc. Theo dõi thay đổi từng ô để giai đoạn sau.
- [x] TL-07. Kiểm thử tích hợp DB thử kiểm tra lịch sử và nội dung bản gỡ, quyền đọc nguồn, phân quyền cộng tác phòng và tài liệu cá nhân. Hai lần khôi phục đồng thời tạo một nhật ký. Chrome trên DB thử đã đăng, gỡ XLSX, mở lịch sử từ Đã gỡ và khôi phục về liên kết ban đầu. Ca giao diện mô phỏng trình Office. Ca tích hợp kiểm tra byte bản gốc/bản sửa và từ chối ghi qua phiên chỉ đọc.
- [x] Lưu tệp kết quả riêng của chat vào thư viện qua thẻ chọn đích. Hỗ trợ tạo thư mục, đổi tên, sao chép, di chuyển trong cùng khu vực, gỡ và khôi phục theo quyền hiện hành. Xác nhận ghi cùng biên nhận của tin nhắn. Nút lưu trực tiếp chống trùng theo tệp, đích và tên. Mở lại tệp hiển thị các bản đã lưu mà tài khoản vẫn có quyền xem. Kiểm thử PostgreSQL riêng đã xác nhận gửi đồng thời, phục hồi, phân tách tài khoản và thu hồi quyền. Chrome đã kiểm chứng lưu PDF từ tin nhắn, mở lại đúng liên kết, đổi tên qua thẻ và đọc lại kết quả sau khi tải trang.
- [x] TL-08. Chat tra thư viện, đọc kỳ từ XLSX, lập bảng trước/sau và tạo bản sao sau xác nhận. Đã kiểm tra trên PostgreSQL riêng với OpenAI giả lập: sử dụng bản chỉnh sửa mới nhất, gửi xác nhận đồng thời, trùng tên, nguồn đổi sau khi lập nháp, chặn tài liệu ngoài quyền và thu hồi quyền khi chuyển phòng.
- [x] TL-08. Sáu ca xử lý Excel bao gồm đổi tháng/năm, tuần 53, ngày nhuận, ô ngày rời và tiêu đề dễ nhầm với hạn công việc. Kiểm tra bốn bản Excel thực tế trong bộ nhớ. Chrome với nhà cung cấp giả lập đã thử tìm, xem trước, tạo, mở lại, kiểm tra quyền và khôi phục bản nháp đã lưu trữ trên máy tính và khung di động.
- [x] TL-08. Đã thử nút **Chọn** trên Chrome với hội thoại lưu theo định dạng cũ, hai Excel trùng tên ở hai thư mục, mở xem ở thẻ mới, chọn bằng bàn phím, giữ tin đang soạn và tệp đính kèm trên điện thoại. PostgreSQL riêng và OpenAI giả lập xác nhận đúng mã nguồn, từ chối lựa chọn từ hội thoại khác và chỉ tạo bản sao sau bước xác nhận.
- [x] TL-09–10. Kiểm thử PostgreSQL riêng xác nhận đổi tên vẫn mở và tải đúng tên, giữ lịch sử, từ chối đổi bằng phiên cũ. Sao chép từ nguồn chỉ xem sang thư mục cá nhân trả đúng nội dung đã sửa gần nhất. Kiểm tra quyền ở đích, lịch sử riêng và gửi lặp đồng thời. Chrome trên DB thử đã đổi tên XLSX từ menu của dòng và sao chép từ Dùng chung sang Cá nhân.
- [ ] Người phụ trách tự cấp quyền cộng tác, đăng báo cáo thật và nghiệm thu tại phòng ban.
- [ ] Trước vận hành chính thức, thử khôi phục kết hợp DB và tệp thật trên ổ lưu trữ đích, thử mất kết nối khi gửi lại, đầy đĩa và tải đồng thời ở giới hạn dung lượng.
