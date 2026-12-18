# Ranh giới giữa các phân hệ SDG ERP

**18/12/2026** · Đã chuẩn hóa phần dùng chung nhóm 01–12. [Nhóm 13–16](../RA-SOAT-PHU-THUOC-PHAN-HE.md#doi-chieu-13-16) đã rà, chưa sửa ứng dụng. Hoãn rà soát các luồng AI ghi dữ liệu nghiệp vụ.

[A. Yêu cầu](#a-đặc-tả-yêu-cầu) · [B. Kỹ thuật](#b-thiết-kế-kỹ-thuật) · [Danh mục theo tệp và dòng](../RA-SOAT-PHU-THUOC-PHAN-HE.md) · [Backend hiện hành](../../.agents/rules/BACKEND-RULES.md) · [Quy trình duyệt](../../AGENTS.md#quy-trình-duyệt-ba-rule-kỹ-thuật-chung)

## A. Đặc tả yêu cầu

Người phụ trách kỹ thuật cần biết phần nào có thể sửa độc lập, phần nào cần kiểm tra các bên cùng sử dụng. Đây là kế hoạch điều phối kỹ thuật. Người dùng ERP giữ nguyên thao tác, quyền và dữ liệu.

| Mã | Kết quả cần kiểm tra |
| --- | --- |
| R1 | Từ từng nhóm tra được tệp gọi, dòng, tệp đích, hàm hoặc kiểu dữ liệu liên quan. |
| R2 | Phân biệt tiện ích đặt sai chỗ, tích hợp nghiệp vụ, vòng phụ thuộc và điểm đọc/ghi dữ liệu cần xem lại. |
| R3 | Sau từng đợt sửa, các luồng cũ cho kết quả tương đương, kể cả khi thiếu quyền hoặc thao tác thất bại. |

**Quyết định** · Dùng [quy tắc Backend mục 1.2](../../.agents/rules/BACKEND-RULES.md#12-ranh-giới-phân-hệ-và-mã-nguồn-dùng-chung). SGDERP tham khảo [Spring Modulith về kiểm tra biên mô-đun và chu trình](https://docs.spring.io/spring-modulith/reference/verification.html). Việc đưa mọi hàm vào thư viện chung sẽ làm mất trách nhiệm của từng bên.

Người phụ trách duyệt quy chuẩn chung và chọn phạm vi sửa. Người triển khai đối chiếu từng nhóm với rule của bên sở hữu. Dùng phân tích cú pháp để đếm và tìm đường dẫn, không cần gửi mã nguồn cho dịch vụ AI.

## B. Thiết kế kỹ thuật

### Thiết kế DB cần giữ

Giữ PostgreSQL, Prisma và các quan hệ hiện tại. Namespace nhóm bảng, còn chủ nghiệp vụ xác định theo chức năng. Kế hoạch năm và Công việc cùng dùng `cong_viec`. Truy vấn hoặc khóa ngoại qua schema chưa đủ kết luận sai ranh giới. [Danh sách ghi](../RA-SOAT-PHU-THUOC-PHAN-HE.md#ghi) và [SQL trực tiếp](../RA-SOAT-PHU-THUOC-PHAN-HE.md#sql) cần đối chiếu riêng.

Không thêm bảng, migration, vai trò, màn hình hay luồng tệp cho đợt rà này. Không tác động dữ liệu đang chạy. Khi tách xử lý phải giữ phạm vi công ty, quyền theo hồ sơ, điều kiện cập nhật đồng thời, giao dịch, lịch sử và hoàn tác khi lỗi. Kiểm tra riêng tải lên, xem, tải xuống và chia sẻ theo quyền gốc với những nhóm xử lý tệp.

### Kết quả và bước tiếp theo

- [x] R1 · [Quét 670 tệp JS/TS](../RA-SOAT-PHU-THUOC-PHAN-HE.md#pham-vi), ghi 381 tham chiếu chéo theo cách phân nhóm của báo cáo.
- [x] R2 · [Phân loại](../RA-SOAT-PHU-THUOC-PHAN-HE.md#danh-muc) 31 tham chiếu ưu tiên, 108 cần xem lại và 242 đầu mối tích hợp. Lập chỉ mục vòng phụ thuộc, Prisma, SQL và script.
- [x] Bổ sung mục 1.2 của rule Backend theo nội dung đã duyệt. Giữ các tích hợp có chủ sở hữu rõ ràng.
- [x] R3.1 · Nhóm 01. Dùng chung ngày Việt Nam, ngày lịch và định dạng VND. Giữ cách xử lý ngày trống, năm hợp lệ và tính khấu hao của từng nghiệp vụ.
- [x] R3.2 · Nhóm 06, 07, 09. Tách kiểm tra cây vị trí, tìm người và phòng, kiểu dữ liệu và giá trị biểu mẫu khỏi nơi sử dụng riêng. Bản đồ 3D dùng chức năng gán vị trí do Tài sản cung cấp.
- [x] R3.3 · Nhóm 02–05. Tách kiểm tra tệp, xử lý Word, Excel, PDF, QR, ONLYOFFICE và bốn worker. Từng bên giữ quyền, mẫu, nội dung và quyết định lưu.
- [x] R3.4 · Nhóm 08, 10–12. Tách khai báo phiên, danh mục quyền Công việc, điều hướng, khung giao diện và chuông chung. Xem [các điểm tích hợp](../ARCHITECTURE.md#ranh-giới-phân-hệ-trong-một-ứng-dụng).
- [x] R3.5 · ESLint chặn backend lấy mã giao diện và thư viện `src/lib/shared` phụ thuộc ngược ra ngoài thư mục này trong dự án. Chưa tự động kiểm tra hợp đồng của mọi phân hệ.
- [x] R3.6 · Quét lại 698 tệp JS/TS. Không còn 89 cặp tệp gọi và tệp đích ban đầu của nhóm 01–12, gồm 31 tham chiếu ưu tiên. Còn 341 tham chiếu chéo theo cách phân loại của báo cáo, kể cả tích hợp hợp lệ. Số cặp đã thay đổi không phải số lỗi đã sửa. Không phát hiện vòng chỉ gồm import lúc chạy. Sáu vòng còn có tham chiếu kiểu dữ liệu (AI 4, Quy trình 1, Phòng ban 1).
- [x] Kiểm tra TypeScript, ESLint và build trong bản sao tách biệt. Bản đóng gói có đủ bốn worker. Đạt 241 kiểm thử đơn vị, gồm chuyển Word và Excel sang PDF bằng LibreOffice. Đạt 131 ca tích hợp trong 17 bộ đã chọn trên PostgreSQL tạm, gồm 7 ca gắn vị trí tài sản. Chưa chạy toàn bộ kiểm thử tích hợp hoặc E2E trình duyệt. Cảnh báo phiên bản Next.js vẫn cần rà riêng.
- [x] R1, R2 · [Đối chiếu 11/11 tham chiếu nhóm 13–16](../RA-SOAT-PHU-THUOC-PHAN-HE.md#doi-chieu-13-16). Không thấy vòng qua 11 liên kết ở cấp tệp. Đạt 39 ca đơn vị liên quan và tái hiện riêng bốn tình huống bằng dữ liệu giả. Chưa chạy tích hợp DB, trình duyệt hoặc chat toàn tuyến trong đợt rà này.
- [ ] R3 · Đề xuất sửa theo thứ tự cấp tài khoản kèm hồ sơ, giữ lượt gợi ý kế hoạch, kiểm tra nơi sử dụng phụ kiện, xử lý đích QR bị lặp. Bổ sung ca hồi quy cho từng nhóm và ghi rõ hàm được phép gọi liên phân hệ.
- [ ] Đối chiếu các vòng còn lại và những điểm tích hợp khác với chủ nghiệp vụ, gồm lệnh Prisma và SQL. Chỉ mở rộng ESLint khi đã xác định rõ đường gọi hợp lệ.
- [ ] Nhóm 17–20 để đợt sau theo phạm vi ưu tiên. Khi rà luồng ghi của AI, so với thao tác trực tiếp về quyền, xác nhận, giao dịch và lịch sử.
