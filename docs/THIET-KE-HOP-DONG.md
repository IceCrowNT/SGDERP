# PC01 · Từ điển dữ liệu hợp đồng

**Cơ sở dữ liệu đến giai đoạn 6 · 24/12/2026** · [Kế hoạch PC01](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#thiết-kế-db-cần-giữ) · [Quy tắc nghiệp vụ](../.agents/rules/CONTRACT-MANAGEMENT-RULES.md) · [Sơ đồ tuần tự](#so-do-tuan-tu) · [Sơ đồ liên kết](#quan-hệ-giữa-các-bảng)

ERP local có tám bảng với **126 cột** sau khi thêm [lịch sử cập nhật sổ](../prisma/migrations/20261224120000_pc01_lich_su_thong_tin/migration.sql), [liên kết phụ lục](../prisma/migrations/20261223013508_pc01_lien_ket_phu_luc/migration.sql), [mốc và lần nhắc](../prisma/migrations/20261222100200_pc01_nhac_han/migration.sql), [hạn theo bước](../prisma/migrations/20261222040548_pc01_han_tung_buoc/migration.sql), [tài liệu kèm theo](../prisma/migrations/20261222033956_pc01_tai_lieu_kem/migration.sql), [bản Word theo lượt Pháp chế](../prisma/migrations/20261222031126_pc01_ban_phap_che/migration.sql), [luồng duyệt nội bộ](../prisma/migrations/20261222012830_pc01_luong_duyet_noi_bo/migration.sql) và [danh sách thay đổi sau thương thảo](../prisma/migrations/20261221084409_pc01_sua_sau_thuong_thao/migration.sql) vào [thiết kế PC01](../prisma/migrations/20261217180000_hop_dong_pc01/migration.sql). [Hai cấp duyệt riêng của KHĐT](../prisma/migrations/20261219090000_pc01_khdt/migration.sql) và việc chốt bản đi thương thảo dùng lại năm bảng nghiệp vụ ban đầu. Các bước tiếp theo nằm trong [lộ trình PC01](LO-TRINH-HOP-DONG-PC01.md).

[Giai đoạn 2](../prisma/migrations/20261218083000_pc01_thong_bao_va_ai/migration.sql) giữ 89 cột. Ngoài schema này, `cong_viec.thong_bao_cong_viec.hop_dong_id` liên kết hồ sơ trong cùng công ty, duy nhất theo hồ sơ và tài khoản nhận cho lượt chờ. [Mốc 6](../prisma/migrations/20261220090000_pc01_thong_bao_doi_chieu/migration.sql) thêm `bao_cao_doi_chieu_id` có thể trống, FK theo công ty, hợp đồng và tệp. Thông báo chỉ xem duy nhất theo từng báo cáo và tài khoản, độc lập với lượt chờ. Lượt mới thay thông báo chờ cũ, lịch sử vẫn ở `luot_xu_ly_hop_dong`. Hai mã tác vụ của Hợp đồng dùng cấu hình và nhật ký AI sẵn có. Khi lưu [cấu hình chung](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#cấu-hình-ai-riêng-cho-hợp-đồng), ERP cập nhật đồng thời hai dòng tác vụ, gồm cả cột `ai.cau_hinh_tac_vu_ai.huong_dan`.

Khi trình, so SHA-256 tệp nguồn với bản vừa trình. Nếu giống, giữ số bản, tệp và thông tin chốt cũ. Nếu khác, ghi bản mới. Mỗi lần trình tăng `dot_xu_ly`, ghi lượt `TRINH_DUYET`, lượt tự duyệt nếu có và mở lượt kế trong cùng giao dịch. PDF tải lên có thể làm cả nguồn và bản trình. DOCX có PDF riêng. Ý kiến giữ ID bản, ID PDF, trang, vùng theo tỉ lệ và đoạn trích nếu có. Phản hồi trỏ tới ý kiến gốc cùng bản.

| Bảng trong schema `hop_dong` | Số cột | Một dòng biểu diễn |
| --- | ---: | --- |
| [`hop_dong`](#ho-so) | 31 | Hồ sơ hợp đồng gốc hoặc phụ lục phát sinh. |
| [`tep_hop_dong`](#tep) | 19 | Một dòng mô tả một tệp trong kho riêng của ERP. |
| [`phien_ban_hop_dong`](#phien-ban) | 11 | Mỗi dòng giữ nội dung và thông tin của một bản đã trình. |
| [`luot_xu_ly_hop_dong`](#luot-xu-ly) | 22 | Một lượt cá nhân hoặc một ứng viên trong nhóm cùng xử lý một vai trò. |
| [`y_kien_hop_dong`](#y-kien) | 16 | Một dòng cho mỗi ý kiến hoặc phản hồi. |
| [`cau_hinh_han_hop_dong`](THIET-KE-HAN-VA-NHAC-VIEC-HD21.md#cau-hinh) | 5 | Một phiên bản cài đặt hạn của công ty. |
| [`han_xu_ly_hop_dong`](THIET-KE-HAN-VA-NHAC-VIEC-HD21.md#han) | 16 | Một hạn chung cho các lượt cùng bước và nhánh. |
| [`lan_nhac_hop_dong`](THIET-KE-HAN-VA-NHAC-VIEC-HD21.md#lan-nhac) | 6 | Dấu đã nhắc một tài khoản ở một mốc của hạn. |

Cột **Bắt buộc** ghi **Có** khi DB yêu cầu giá trị, kể cả giá trị tự sinh. **Không** cho phép NULL và có thể phải điền khi đến một bước cụ thể. PK là khóa chính, FK là khóa ngoại, UNIQUE là ràng buộc duy nhất. Các khóa ghép ghi bên dưới bảng. Thời điểm dùng múi giờ và độ chính xác đến mili giây, còn ngày nghiệp vụ chỉ lưu ngày theo lịch.

<a id="ho-so"></a>

## 1. Hồ sơ hợp đồng · `hop_dong`

Một hồ sơ từ lúc lưu nháp đến khi lưu chính thức hoặc hủy. Mã nội bộ giữ nguyên qua các lần trình.

| Tên cột | Kiểu PostgreSQL | Bắt buộc | Khóa và tham chiếu | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `id` | `int` | Có | `PK` | Khóa chính tự tăng. |
| `company_id` | `int` | Có | `FK → cong_ty.id` | Công ty sở hữu dữ liệu. |
| `parent_id` | `int` | Không | `FK → hop_dong.id` cùng công ty | [Hợp đồng gốc](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#liên-kết-cha-và-phụ-lục) của phụ lục phát sinh. NULL với hồ sơ gốc. |
| `ma` | `varchar(40)` | Có | — | Mã hồ sơ ERP sinh từ sequence, ví dụ HD-101. |
| `ma_yeu_cau` | `uuid` | Có | — | Mã yêu cầu tạo nháp để chống tạo trùng khi gửi lại. |
| `so_hop_dong` | `varchar(100)` | Không | — | Số ghi trên văn bản, có thể bổ sung sau. |
| `ten` | `varchar(255)` | Có | — | Tên hợp đồng hiển thị trong sổ. |
| `loai_hop_dong` | `varchar(100)` | Không | — | Nhóm nghiệp vụ, ví dụ thuê kho hoặc dịch vụ. |
| `luong_duyet_noi_bo` | `varchar(12)` | Không | — | Hồ sơ KHĐT chọn `THONG_THUONG` (mặc định khi lập) hoặc `QUA_BQLDA`. Cho phép trống ở hồ sơ cũ và phòng khác. |
| `ten_doi_tac` | `varchar(255)` | Không | — | Tên bên đối tác. Đề xuất yêu cầu khi trình lần đầu. |
| `ma_so_thue_doi_tac` | `varchar(50)` | Không | — | Mã số thuế của đối tác nếu có, giữ cả số 0 đầu. |
| `gia_tri` | `numeric(20,2)` | Không | — | Giá trị hợp đồng. Để trống nếu chưa xác định. |
| `tien_te` | `char(3)` | Không | — | Mã tiền tệ đi cùng giá trị, ví dụ VND hoặc USD. |
| `department_id` | `int` | Có | `FK → phong_ban.id` | Phòng hoặc bộ phận trực tiếp của người lập khi khởi tạo. |
| `tai_khoan_lap_id` | `int` | Có | `FK → tai_khoan.id` | Tài khoản tạo hồ sơ và mặc định thương thảo. |
| `nhan_su_lap_id` | `int` | Có | `FK → nhan_su.id` | Chủ tài khoản tại thời điểm lập hợp đồng. |
| `trang_thai` | `varchar(32)` | Có | — | Giai đoạn xử lý hiện tại. Mặc định NHAP. |
| `dot_xu_ly` | `int` | Có | — | Đợt đang xử lý. Khởi tạo bằng 0, tăng khi mở đợt mới. |
| `so_phien_ban_hien_tai` | `int` | Có | — | Số bản chốt gần nhất. Bằng 0 nếu chưa trình. |
| `phien_ban_ghi` | `int` | Có | — | Số kiểm soát ghi đồng thời, bắt đầu từ 1. |
| `tep_lam_viec_id` | `int` | Không | `FK → tep_hop_dong.id` | Tệp soạn thảo hiện hành, có thể đổi khi lưu nháp. |
| `phien_ban_chot_muc_1_id` | `int` | Không | `FK → phien_ban_hop_dong.id` | Bản đầu tiên đã qua các cấp nội bộ, Pháp chế và cả hai cấp Kế toán. |
| `ngay_ky` | `date` | Không | — | Ngày ký trên hợp đồng chính thức. |
| `ngay_hieu_luc` | `date` | Không | — | Ngày hợp đồng bắt đầu có hiệu lực. |
| `ngay_het_han` | `date` | Không | — | Ngày hết hiệu lực nếu có thời hạn xác định. |
| `lich_su_thong_tin` | `jsonb` | Có | — | Mặc định `[]`. Mỗi lần thay đổi thông tin sổ lưu người thực hiện, thời điểm, trường và giá trị trước/sau. |
| `noi_luu_ban_giay` | `varchar(500)` | Không | — | Vị trí lưu bản giấy, ví dụ tủ, ngăn và số hộp. |
| `tep_luu_tru_id` | `int` | Không | `FK → tep_hop_dong.id` | Tệp Văn thư duyệt lưu chính thức sau đối chiếu. |
| `hoan_thanh_luc` | `timestamptz(3)` | Không | — | Thời điểm duyệt lưu trữ thành công. |
| `created_at` | `timestamptz(3)` | Có | — | Thời điểm tạo, mặc định now(). |
| `updated_at` | `timestamptz(3)` | Có | — | Thời điểm cập nhật gần nhất do Prisma ghi. |

- UNIQUE (company_id, ma) và UNIQUE (company_id, tai_khoan_lap_id, ma_yeu_cau). Số hợp đồng ghi trên giấy có thể khác mã ERP.
- Khi chưa trình, dùng quản lý theo HR, trừ khi phòng lập có mã `KHDT` và hồ sơ chọn `QUA_BQLDA`. Khi đó hai bước nội bộ là CHO_DUYET_KHDT → CHO_DUYET_BQLDA. Khi trình lại, giữ luồng của đợt đầu theo lịch sử lượt xử lý. Cả hai luồng đều chuyển tiếp đến THAM_DINH_PHAP_CHE.
- Với tuyến thông thường, từ NHAP, qua CHO_TRUONG_BO_PHAN nếu thuộc bộ phận, rồi CHO_TRUONG_PHONG → THAM_DINH_PHAP_CHE → KE_TOAN_TRUONG → TRUONG_PHONG_KE_TOAN. Chốt mức 1 một lần khi đủ kết quả trên cùng bản và đợt.
- Trước chốt mức 1, BO_SUNG trả về người lập. Trình lại từ cấp đầu trong đợt mới, kể cả khi chỉ giải trình. Sau chốt mức 1, THUONG_THAO có thể lặp qua THAM_DINH_LAI. Yêu cầu sửa khi DUYET_DONG_THOI đưa hồ sơ về THUONG_THAO.
- [DA_CAT và DA_DUNG](../prisma/migrations/20261222100300_pc01_cat_dung_ho_so/migration.sql) tách nháp cất khỏi quyết định dừng hồ sơ. NHAP ↔ DA_CAT không tạo lượt. Dừng trước ký nháy tạo một quyết định DUNG_HO_SO với người thực hiện và lý do trên bản hiện hành, đóng ứng viên nhóm bằng DONG_NHOM, đóng phiếu cá nhân bằng DA_HUY và KET_THUC_LUOT. Giữ nguyên các lượt đã xử lý.
- Sau CHO_KY_NHAY, hồ sơ qua CHO_BAN_QUET rồi CHO_LUU_TRU. Văn thư quyết định HOAN_THANH, CHO_XAC_NHAN_LAI hoặc DA_HUY. Chỉ khi hoàn thành mới ghi tep_luu_tru_id và hoan_thanh_luc. Hồ sơ đã hủy giữ nguyên mã, tệp, ý kiến và lịch sử. Lập lại từ đầu tạo hồ sơ mới.
- Khi có giá trị phải có tiền tệ. Với VND dùng số nguyên đồng. Nếu có cả hai ngày hiệu lực và hết hạn, ngày hết hạn không sớm hơn ngày hiệu lực.

<a id="tep"></a>

## 2. Tệp hợp đồng · `tep_hop_dong`

Một dòng mô tả một tệp trong kho riêng của ERP. Nội dung Word, PDF và bản quét nằm trong kho tệp.

| Tên cột | Kiểu PostgreSQL | Bắt buộc | Khóa và tham chiếu | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `id` | `int` | Có | `PK` | Khóa chính tự tăng. |
| `company_id` | `int` | Có | `FK → cong_ty.id` | Công ty sở hữu dữ liệu. |
| `hop_dong_id` | `int` | Có | `FK → hop_dong.id` | Hồ sơ sở hữu tệp. |
| `phien_ban_id` | `int` | Không | `FK → phien_ban_hop_dong.id` | Phiên bản nhận phụ lục hoặc chứng từ kèm theo. |
| `phien_ban_da_duyet_id` | `int` | Không | `FK → phien_ban_hop_dong.id` | Bản đã duyệt làm căn cứ cho tệp ký nháy, bản quét và báo cáo đối chiếu. |
| `loai_tep` | `varchar(32)` | Có | — | Vai trò của tệp trong soạn thảo, trình duyệt hoặc lưu trữ. |
| `khoa_luu_tru` | `uuid` | Có | `UNIQUE` | Khóa định vị nội dung trong kho riêng. |
| `ten_tep_goc` | `varchar(255)` | Có | — | Tên tệp cho người dùng nhận diện. |
| `loai_mime` | `varchar(120)` | Có | — | Định dạng tệp đã kiểm tra, ví dụ application/pdf. |
| `kich_thuoc` | `int` | Có | — | Dung lượng tính theo byte, lớn hơn 0. |
| `sha256` | `char(64)` | Có | — | Mã băm của nội dung để kiểm tra toàn vẹn. |
| `tai_khoan_tao_id` | `int` | Có | `FK → tai_khoan.id` | Tài khoản tải lên hoặc yêu cầu tạo tệp. |
| `ma_yeu_cau` | `uuid` | Có | — | Mã riêng cho mỗi thao tác thêm một tệp. |
| `nhom_tai_lieu` | `uuid` | Không | — | Mã chung của các bản thuộc cùng tài liệu kèm theo, lấy từ yêu cầu đầu tiên. |
| `luot_xu_ly_id` | `int` | Không | `FK → luot_xu_ly_hop_dong.id` | Lượt tải tệp. Nháp ban đầu chưa có lượt. |
| `go_luc` | `timestamptz(3)` | Không | — | Thời điểm gỡ riêng bản này khỏi danh sách và quyền tải. |
| `tep_xem_truoc_id` | `int` | Không | `FK → tep_hop_dong.id` | PDF tạo từ tệp Office trong cùng hồ sơ và công ty. |
| `thay_doi_thuong_thao` | `jsonb` | Không | — | Tệp nguồn của nháp sau thương thảo giữ mốc phiên bản, ID cặp tệp gốc và [danh sách thay đổi](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#vi-tri-thuong-thao). Nháp bôi đen có mã băm yêu cầu và lý do từng mục. Word tải lại hoặc lưu toàn văn có kết quả đối chiếu chỉ đọc và trạng thái xử lý. |
| `created_at` | `timestamptz(3)` | Có | — | Thời điểm tạo, mặc định now(). |

- [Tài liệu của hồ sơ](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#tai-lieu-kem-theo) dùng `TAI_LIEU_KEM` và `PDF_TAI_LIEU_KEM`, để trống cả hai cột phiên bản. Chỉ dòng nguồn có nhóm. Bản hiện hành có ID lớn nhất trong nhóm sau khi loại các bản đã gỡ. Hai FK mới kiểm tra cùng hồ sơ và công ty.
- UNIQUE (hop_dong_id, ma_yeu_cau). Lưu NGUON, LAM_VIEC và PDF_TRINH trước khi tạo phiên bản. Để trống cả hai cột phiên bản trên các tệp này. Phiên bản trỏ tới tệp nguồn và PDF đã chốt.
- Khi lưu nháp Word, có thể đã có dòng `LAM_VIEC` nhưng chưa có `PDF_TRINH`. Tìm PDF theo cùng công ty, hồ sơ và `ma_yeu_cau` sinh từ khóa lưu trữ của đúng tệp nguồn. Khi ghi PDF nền, khóa lại hồ sơ và kiểm tra `tep_lam_viec_id` còn trỏ tới nguồn đó. Giữ nguyên `phien_ban_ghi` để không làm mất hiệu lực thao tác đang thực hiện. [Đồng bộ bản xem](../src/lib/contract-preview.ts)
- PHU_LUC và CHUNG_TU đi theo phien_ban_id. Mỗi bản trình giữ bộ tệp riêng. KY_NHAY, BAN_KY (bản quét đã ký) và BAO_CAO_DOI_CHIEU đi theo phien_ban_da_duyet_id. Hai cột liên kết phiên bản loại trừ nhau.
- Người lập ký nháy bằng QR nhân sự. Chuyển ngay bản số ký nháy cho người lưu trữ. Giữ riêng PDF đã duyệt. In QR hợp đồng ở góc dưới trái mỗi trang, gồm cả tệp đính kèm. QR mở đúng bộ ba ID hồ sơ, phiên bản và tệp theo quyền. [PDF đi thương thảo](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#qr-thuong-thao) dùng ID tệp PDF của phiên bản. [Bộ PDF trình ký](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#ky-nhay) giữ số V. Mỗi PDF có ID riêng. Tệp chính dùng cùng mã yêu cầu với lượt ký. Tệp kèm có mã yêu cầu riêng. Lượt KY_NHAY lưu người ký và thời điểm, sau đó mở nhóm VAN_THU tại CHO_BAN_QUET.
- Văn thư hoặc Kế toán tải bản quét sau khi nhận giấy Tổng Giám đốc đã ký. ERP đối chiếu với bộ ký nháy và liệt kê sai khác theo trang, AI gợi ý trang cần ưu tiên. Giữ báo cáo thành tệp riêng để Văn thư xem trước khi quyết định.
- Báo cáo BAO_CAO_DOI_CHIEU lưu ID và SHA-256 của bản quét và từng PDF đã ký nháy. Mã yêu cầu được suy từ khóa lưu trữ bản quét, mỗi bản quét có tối đa một báo cáo. Nhật ký chung ghi ID hồ sơ, phiên bản, hai tệp, báo cáo và lượt quyết định. Mỗi lần thay bản quét tạo tệp mới. Kiểm tra lại các ID và mã băm trước khi nhận kết quả AI và trước khi duyệt lưu.
- Khi đối chiếu phát hiện khác biệt, chuông báo cho người kết luận Pháp chế, Kế toán trưởng và Trưởng phòng Kế toán của đợt duyệt cuối. Họ mở báo cáo theo quyền và trao đổi ngoài ERP. Sự kiện này chỉ gửi thông báo, không sinh thêm lượt xử lý hoặc quyết định cho ba người.

<a id="phien-ban"></a>

## 3. Phiên bản văn bản · `phien_ban_hop_dong`

Mỗi dòng giữ nội dung và thông tin của một bản đã trình. Một phiên bản có thể được xử lý qua nhiều đợt.

| Tên cột | Kiểu PostgreSQL | Bắt buộc | Khóa và tham chiếu | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `id` | `int` | Có | `PK` | Khóa chính tự tăng. |
| `company_id` | `int` | Có | `FK → cong_ty.id` | Công ty sở hữu dữ liệu. |
| `hop_dong_id` | `int` | Có | `FK → hop_dong.id` | Hợp đồng sở hữu phiên bản. |
| `so_phien_ban` | `int` | Có | — | Số kỹ thuật từ 1. Tên hiển thị theo [mốc nghiệp vụ](../.agents/rules/CONTRACT-MANAGEMENT-RULES.md#phien-ban-nghiep-vu). |
| `tep_nguon_id` | `int` | Có | `FK → tep_hop_dong.id` | Tệp Word hoặc PDF được chốt khi trình. |
| `tep_pdf_id` | `int` | Có | `FK → tep_hop_dong.id` | PDF cố định dùng để xem, đánh dấu và duyệt. |
| `thong_tin_chot` | `jsonb` | Có | — | Tên, số, đối tác, giá trị, tiền tệ và mốc hiệu lực tại thời điểm trình. |
| `tom_tat_thay_doi` | `text` | Không | — | Nội dung thay đổi so với lần trình trước. |
| `tai_khoan_chot_id` | `int` | Có | `FK → tai_khoan.id` | Tài khoản xác nhận trình phiên bản này. |
| `nhan_su_chot_id` | `int` | Có | `FK → nhan_su.id` | Nhân sự sở hữu tài khoản khi trình. |
| `created_at` | `timestamptz(3)` | Có | — | Thời điểm chốt phiên bản, mặc định now(). |

- UNIQUE (hop_dong_id, so_phien_ban). Tăng bộ đếm so_phien_ban_hien_tai trên hồ sơ đã khóa trong cùng giao dịch tạo phiên bản. Nếu tệp nguồn là PDF, hai cột tệp có thể cùng trỏ đến một tệp.
- Khi tải lên, nháp có nhãn Bản soạn thảo. Lần trình đầu ghi số kỹ thuật 1. Chỉ tăng số khi trình tệp đã thay đổi hoặc chốt bản đi thương thảo có thay đổi. Lưu nháp, giải trình hoặc trình lại nguyên nội dung giữ nguyên phiên bản. Mỗi lần trình lại mở một đợt xử lý mới và giữ lịch sử đợt trước.
- Chốt mức 1 giữ nguyên bản trình. Khi người lập xác nhận toàn bộ chỉnh sửa, ERP tạo bản đi thương thảo mới nếu có thay đổi. Nếu đối tác sửa tiếp, lập nháp riêng trên ERP hoặc tải tệp mới và trình thẩm định lại theo phạm vi đã chọn. Mỗi bên cần hoàn tất trước khi hồ sơ trở về thương thảo.
- Giữ nguyên thông tin đã chốt của từng bản. Ghi chỉnh sửa dữ liệu sổ bằng nhật ký chung. Cần xác định các trường và tệp kèm nào thuộc nội dung bản trình khi so sánh hai lần gửi.

<a id="luot-xu-ly"></a>

## 4. Lượt xử lý và phân công · `luot_xu_ly_hop_dong`

Một dòng cho mỗi người nhận đích danh hoặc ứng viên nhóm ở một bước, đợt và phiên bản. Trạng thái lượt phân biệt quyền đọc tạm với lịch sử đã tham gia.

| Tên cột | Kiểu PostgreSQL | Bắt buộc | Khóa và tham chiếu | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `id` | `int` | Có | `PK` | Khóa chính tự tăng. |
| `company_id` | `int` | Có | `FK → cong_ty.id` | Công ty sở hữu dữ liệu. |
| `hop_dong_id` | `int` | Có | `FK → hop_dong.id` | Hồ sơ cần xử lý và căn cứ xác định người tham gia. |
| `phien_ban_id` | `int` | Có | `FK → phien_ban_hop_dong.id` | Bản cần thẩm định, thương thảo, duyệt hoặc ký. |
| `dot_xu_ly` | `int` | Có | — | Số đợt khi giao. Các nhánh cùng đợt dùng chung số này. |
| `han_xu_ly_id` | `int` | Không | [FK ghép](THIET-KE-HAN-VA-NHAC-VIEC-HD21.md#luot) | Hạn của lượt, trống với lượt cũ, tự duyệt và bước chưa tính hạn. |
| `buoc` | `varchar(32)` | Có | — | Bước nghiệp vụ, ví dụ THAM_DINH_LAI hoặc DUYET_DONG_THOI. |
| `vai_tro` | `varchar(32)` | Có | — | Trách nhiệm trong bước, ví dụ PHAP_CHE hoặc KE_TOAN. |
| `tai_khoan_giao_id` | `int` | Không | `FK → tai_khoan.id` | Người giao đích danh. Để trống nếu ERP tự chuyển bước. |
| `tai_khoan_nhan_id` | `int` | Có | `FK → tai_khoan.id` | Tài khoản được giao hoặc được mời vào nhóm Pháp chế. |
| `nhan_su_nhan_id` | `int` | Có | `FK → nhan_su.id` | Người sở hữu tài khoản nhận tại thời điểm giao. |
| `trang_thai` | `varchar(24)` | Có | — | Trạng thái ứng viên nhóm, lượt cá nhân hoặc kết quả đóng lượt. |
| `quyet_dinh` | `varchar(32)` | Không | — | Kết quả của lượt, gồm cả tự duyệt, trả sửa và quyết định lưu trữ. |
| `ban_tham_dinh` | `jsonb` | Không | [Kiểm tra tệp và ý kiến theo lượt](../prisma/migrations/20261223110000_pc01_doi_ten_ban_tham_dinh/migration.sql) | Word đã cấp và PDF tham chiếu, dấu kiểm tra chỉnh sửa, cặp tệp nhận lại, mã bản nộp có dấu sửa, các lần thay nháp và kết quả so sánh theo [lượt Pháp chế](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#lam-viec-word-phap-che) khi thẩm định lần đầu hoặc thẩm định lại. |
| `pham_vi_tham_dinh_lai` | `varchar(16)` | Không | — | Khi thương thảo thay đổi, chọn PHAP_CHE, KE_TOAN hoặc CA_HAI. |
| `ly_do` | `text` | Không | — | Lý do trả bổ sung, chuyển giao hoặc ghi chú kết luận. |
| `tai_khoan_thuc_hien_id` | `int` | Không | `FK → tai_khoan.id` | Tài khoản thực hiện thao tác kết thúc lượt. |
| `nhan_su_thuc_hien_id` | `int` | Không | `FK → nhan_su.id` | Nhân sự thực hiện tại thời điểm kết thúc lượt. |
| `ket_thuc_luc` | `timestamptz(3)` | Không | — | Thời điểm đóng lượt, kể cả khi chuyển giao hoặc hủy. |
| `ma_yeu_cau` | `uuid` | Không | — | Mã thao tác kết thúc lượt để nhận biết yêu cầu gửi lại. |
| `created_at` | `timestamptz(3)` | Có | — | Thời điểm giao lượt, mặc định now(). |
| `updated_at` | `timestamptz(3)` | Có | — | Thời điểm cập nhật gần nhất do Prisma ghi. |

- Nếu người lập chính là cấp duyệt liền sau, thao tác trình ghi lượt DA_XU_LY với quyết định TU_DUYET, đúng tài khoản, nhân sự và thời điểm. Mỗi cấp nội bộ và mỗi cấp Kế toán có mã bước riêng.
- Với lựa chọn **Qua Ban QLDA**, KHĐT và Ban QLDA lần lượt mở CHO_NHOM theo `KHDT_APPROVE` và `BQLDA_APPROVE`. Người kết luận đầu tiên đóng nhóm của cấp đó. Chỉ tự ghi nhận cấp 1 nếu người lập là người phụ trách KHĐT và có quyền cấp 1. Bốn vai trò đồng duyệt giữ nguyên theo PC01.
- Pháp chế có một dòng CHO_NHOM cho mỗi cặp tài khoản và nhân sự đủ hai quyền giao việc và thẩm định. Khi một người kết luận, ghi DA_XU_LY. Nếu chủ động giao việc, ghi DA_CHUYEN_GIAO và mở CHO_XU_LY cho người được giao. Đóng các ứng viên còn lại bằng DONG_NHOM.
- Kế toán mở CHO_NHOM theo từng quyền CHIEF_APPROVE rồi ACCOUNTING_APPROVE. Kết luận đầu tiên của mỗi cấp đóng nhóm tương ứng. Một cặp tài khoản và nhân sự có thể kết luận cả hai cấp bằng hai lượt, hai mã yêu cầu và hai lần xác nhận. Việc trả bổ sung luôn mở lượt NGUOI_LAP ở BO_SUNG.
- Khi chốt, kiểm tra các lượt DA_XU_LY hợp lệ của cùng đợt và bản. Gán `phien_ban_chot_muc_1_id` về bản đã trình, mở CHO_XU_LY ở THUONG_THAO cho đúng cặp tài khoản và nhân sự lập. Giữ nguyên số bản, số đợt và tệp.
- Khóa nhóm gồm công ty, hợp đồng, đợt, phiên bản, bước và vai trò. Đặt ba chỉ mục UNIQUE có điều kiện cho một ứng viên CHO_NHOM mỗi cặp trong nhóm, một lượt cá nhân CHO_XU_LY mỗi nhóm và một kết luận DA_XU_LY mỗi nhóm.
- Khóa hồ sơ rồi khóa các dòng trong nhóm theo ID tăng dần. Kiểm tra lại quyền và trạng thái. Kết thúc nhóm, ghi kết quả, mở bước sau, ghi nhật ký và chuông trong cùng giao dịch. Chống gửi lặp theo (company_id, tai_khoan_thuc_hien_id, ma_yeu_cau).
- Mỗi lần gửi thẩm định lại hay chuyển duyệt đồng thời mở một đợt mới. Ghi `pham_vi_tham_dinh_lai` trên lượt gửi và từng lượt THAM_DINH_LAI. Mở lần lượt Pháp chế → Kế toán trưởng → Trưởng phòng Kế toán theo `vai_tro` khi chọn CA_HAI. Nếu chỉ chọn một phòng thì bỏ qua cấp của phòng còn lại. Chỉ tạo lượt và hạn của cấp kế tiếp khi cấp hiện tại đồng ý. Trong cùng giao dịch, nếu Pháp chế có nháp, bàn giao bản sạch và giữ nguyên cặp tệp của phiên bản đã trình. Khi yêu cầu sửa, lưu YEU_CAU_SUA, đóng các lượt còn chờ và mở lại THUONG_THAO cùng đợt để người lập xử lý.
- Đợt duyệt cuối có bốn lượt theo vai trò trên cùng bản. Người kiêm hai cấp Kế toán có hai ID lượt riêng và một thông báo chung cho hồ sơ. Khi đủ phiếu, mở một lượt CHO_KY_NHAY cho người lập. Nếu Trưởng phòng tự lập, ghi TU_DUYET cho phần Trưởng phòng ngay khi mở đợt. Vẫn phải chờ đủ quyết định của người kết luận Pháp chế, Kế toán trưởng và Trưởng phòng Kế toán.

<a id="y-kien"></a>

## 5. Ý kiến và đánh dấu · `y_kien_hop_dong`

Một dòng cho mỗi ý kiến hoặc phản hồi. Vị trí đánh dấu luôn gắn với tài liệu đang được xem tại thời điểm nhận xét.

| Tên cột | Kiểu PostgreSQL | Bắt buộc | Khóa và tham chiếu | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `id` | `int` | Có | `PK` | Khóa chính tự tăng. |
| `company_id` | `int` | Có | `FK → cong_ty.id` | Công ty sở hữu dữ liệu. |
| `hop_dong_id` | `int` | Có | `FK → hop_dong.id` | Giữ phạm vi hội thoại trong cùng hợp đồng. |
| `phien_ban_id` | `int` | Có | `FK → phien_ban_hop_dong.id` | Phiên bản người viết đang nhận xét. |
| `tep_id` | `int` | Không | `FK → tep_hop_dong.id` | PDF đã trình, PDF nháp Pháp chế của đúng người và lượt mở, PDF đã bàn giao cùng phiên bản hoặc phụ lục được đánh dấu. Bắt buộc nếu có vị trí. |
| `luot_xu_ly_id` | `int` | Không | `FK → luot_xu_ly_hop_dong.id` | Lượt phát sinh ý kiến nếu có. |
| `parent_id` | `int` | Không | `FK → y_kien_hop_dong.id` | Ý kiến được trả lời, có thể thuộc phiên bản trước. |
| `tai_khoan_tao_id` | `int` | Có | `FK → tai_khoan.id` | Tài khoản viết ý kiến hoặc phản hồi. |
| `nhan_su_tao_id` | `int` | Có | `FK → nhan_su.id` | Nhân sự viết ý kiến tại thời điểm tạo. |
| `noi_dung` | `text` | Có | — | Nhận xét, trả lời hoặc câu thay thế nếu là đề xuất sửa. |
| `vi_tri` | `jsonb` | Không | — | Trang, vùng tọa độ theo tỷ lệ, trích đoạn và thông tin đề xuất nếu có. |
| `trang_thai` | `varchar(20)` | Có | — | Trạng thái của ý kiến hoặc phản hồi. |
| `tai_khoan_xac_nhan_id` | `int` | Không | `FK → tai_khoan.id` | Tài khoản xác nhận đã xử lý ý kiến gốc. |
| `xac_nhan_luc` | `timestamptz(3)` | Không | — | Lúc xác nhận xử lý xong ý kiến gốc. |
| `created_at` | `timestamptz(3)` | Có | — | Thời điểm tạo, mặc định now(). |
| `updated_at` | `timestamptz(3)` | Có | — | Thời điểm cập nhật gần nhất do Prisma ghi. |

- [DA_XOA](../prisma/migrations/20261222100000_pc01_xoa_y_kien/migration.sql) giữ nội dung gốc trong cơ sở dữ liệu cho hoàn tác, liên kết phản hồi và lịch sử tham gia. Loại khỏi văn bản áp dụng, đánh dấu và nội dung hiển thị. Hoàn tác về MO khi còn đúng tác giả, phiên ghi và lượt. Ghi nhật ký cả hai thao tác.
- Ý kiến gốc mặc định MO, chuyển thành DA_XU_LY khi có người và thời điểm xác nhận. Phản hồi có parent_id dùng PHAN_HOI, không tự đóng ý kiến gốc.
- DB cho phép liên kết từ V1 đến ý kiến V0 cùng hợp đồng. Tuy nhiên, [thao tác trả lời trong ERP](../src/actions/contract-review.ts#L574) hiện chỉ nhận ý kiến gốc thuộc phiên bản đang xử lý. Giữ nguyên ý kiến cha sau khi tạo. Nếu gắn lượt hoặc tệp, chúng phải thuộc đúng bản đang nhận xét.
- Vị trí dùng số trang từ 1 và danh sách vùng x, y, rộng, cao theo tỷ lệ từ 0 đến 1 tính từ góc trên trái. Với bản quét có thể chỉ lưu vùng. Giữ vị trí gốc khi văn bản đổi trang.
- Với chỉnh sửa, `vi_tri.suggestion.reason` lưu lý do. Một lần xác nhận đọc đúng các mục của bản và đợt trên máy chủ. Lưu `resolution` với `status = accepted`, `round`, ID nguồn `before`, ID tệp sau sửa `after` và `batchSize` nếu có nhiều mục. Toàn bộ nhóm có chung thời điểm và người xác nhận.
- **Sửa lại** cập nhật `noi_dung` và `vi_tri.suggestion.reason` của chính ý kiến MO chưa có quyết định. Giữ ID, vùng đánh dấu và liên kết phản hồi. Kiểm tra `updated_at` theo thời điểm mở biểu mẫu để tránh ghi đè giữa các tab.
- Dữ liệu cũ có thể chứa `kept`, `agreed`, `confirmedFileId` hoặc `offset`. Giữ lịch sử các quyết định đã khép lại. Các mục còn mở và các mục đã đồng ý nhưng chưa áp dụng trong đợt hiện tại phải được đưa vào lần xác nhận chung. Không nhận quyết định riêng mới.
- [Tạo bản đi thương thảo](../src/lib/contract-review-copy.ts) kiểm tra lại tệp, người lập, lượt, phiên ghi và danh sách thay đổi trong giao dịch. Các ID trong JSON dùng truy vết, không tạo khóa ngoại. Ghi tệp, ý kiến, phiên bản, lượt và nhật ký cùng nhau. Nếu lỗi thì không đánh dấu đã áp dụng.

## Quan hệ giữa các bảng

Xem [sơ đồ ba bảng về hạn và liên kết lượt](THIET-KE-HAN-VA-NHAC-VIEC-HD21.md) cho phần HĐ-21. Sơ đồ rút gọn dưới đây thể hiện năm bảng nghiệp vụ ban đầu và bốn bảng có sẵn gồm `cong_ty`, `phong_ban`, `tai_khoan`, `nhan_su`. Để dễ theo dõi, các đường nối công ty lặp lại và người tạo tệp, chốt bản, kết thúc lượt, viết hoặc xác nhận ý kiến được liệt kê trong bảng cột phía trên.

```mermaid
erDiagram
    cong_ty ||--o{ hop_dong : "sở hữu"
    phong_ban ||--o{ hop_dong : "phụ trách"
    nhan_su |o--o{ tai_khoan : "sở hữu hiện tại"
    tai_khoan ||--o{ hop_dong : "tài khoản lập"
    nhan_su ||--o{ hop_dong : "nhân sự lúc lập"
    hop_dong |o--o{ hop_dong : "phụ lục phát sinh"
    hop_dong ||--o{ tep_hop_dong : "lưu tệp"
    luot_xu_ly_hop_dong |o--o{ tep_hop_dong : "lượt thêm tài liệu"
    tep_hop_dong |o--o{ tep_hop_dong : "PDF xem trước"
    tep_hop_dong |o--o| hop_dong : "tệp làm việc"
    tep_hop_dong |o--o| hop_dong : "bản lưu trữ"
    phien_ban_hop_dong |o--o| hop_dong : "chốt mức 1"
    hop_dong ||--o{ phien_ban_hop_dong : "chốt nội dung"
    tep_hop_dong ||--o{ phien_ban_hop_dong : "nguồn"
    tep_hop_dong ||--o{ phien_ban_hop_dong : "PDF thẩm định"
    phien_ban_hop_dong |o--o{ tep_hop_dong : "căn cứ ký nháy, quét và đối chiếu"
    tep_hop_dong |o--o{ thong_bao_cong_viec : "báo cáo chỉ xem"
    phien_ban_hop_dong |o--o{ tep_hop_dong : "phụ lục và tệp kèm bản trình"
    hop_dong ||--o{ luot_xu_ly_hop_dong : "có lượt xử lý"
    tai_khoan |o--o{ luot_xu_ly_hop_dong : "giao"
    tai_khoan ||--o{ luot_xu_ly_hop_dong : "ứng viên hoặc nhận đích danh"
    nhan_su ||--o{ luot_xu_ly_hop_dong : "nhân sự lúc nhận"
    phien_ban_hop_dong ||--o{ luot_xu_ly_hop_dong : "giao từng vai trò"
    hop_dong ||--o{ y_kien_hop_dong : "phạm vi trao đổi"
    tep_hop_dong |o--o{ y_kien_hop_dong : "vị trí đánh dấu"
    phien_ban_hop_dong ||--o{ y_kien_hop_dong : "được góp ý"
    luot_xu_ly_hop_dong |o--o{ y_kien_hop_dong : "ghi trong lượt"
    y_kien_hop_dong |o--o{ y_kien_hop_dong : "phản hồi"
```

### Khóa liên kết và toàn vẹn

- Các bảng dùng chung được tham chiếu theo `(id, company_id)`, trừ `cong_ty` theo `id`. Trên hồ sơ đặt `UNIQUE (id, company_id)`. Bốn bảng con tham chiếu hồ sơ qua `(hop_dong_id, company_id)` và có `UNIQUE (id, hop_dong_id, company_id)` để phục vụ các liên kết nội bộ.
- Khi hồ sơ trỏ tới tệp hay bản chốt mức 1, ghép ID đích với ID hồ sơ và công ty. Các liên kết chéo giữa bốn bảng con cũng kiểm tra cùng hợp đồng và công ty. Dùng FK ghép và `ON DELETE RESTRICT` để giữ lịch sử.
- Lượt gắn với ý kiến phải cùng phiên bản. Thêm `UNIQUE (id, phien_ban_id, hop_dong_id, company_id)` trên lượt để làm đích của FK này. Với `parent_id`, chỉ ràng buộc cùng hợp đồng và công ty để trả lời được qua các phiên bản. Khi đánh dấu, kiểm tra tệp là PDF của phiên bản hoặc phụ lục gắn với phiên bản đó.
- Ghi hồ sơ nháp trước, để trống các liên kết tệp và mốc chốt. Tạo tệp trước khi tham chiếu từ phiên bản. Cập nhật con trỏ trên hồ sơ sau khi có bản ghi đích. Chốt bản, cấp số, tạo lượt và ghi nhật ký trong cùng giao dịch.
- `phien_ban_ghi` chống ghi đè. `so_phien_ban` theo nội dung văn bản. `dot_xu_ly` theo đợt nghiệp vụ. Mở lại một bước đã kết luận cần đợt mới. Tại cùng thời điểm, mỗi vai trò của một bước trong đợt chỉ xử lý một bản.
- Dùng `(company_id, hop_dong_id, dot_xu_ly, phien_ban_id, buoc, vai_tro)` làm khóa nhóm. Hai chỉ mục duy nhất cho `CHO_XU_LY` và `DA_XU_LY` dùng riêng khóa nhóm, mỗi trạng thái một chỉ mục. Chỉ mục duy nhất cho `CHO_NHOM` ghép thêm `tai_khoan_nhan_id` và `nhan_su_nhan_id`. Các chỉ mục này chỉ kiểm soát từng trạng thái. Dưới khóa hồ sơ, phải kiểm tra đúng đợt hiện hành và ngăn nhóm ứng viên cùng mở với lượt cá nhân hoặc sau kết luận.
- Khi một người kết luận hoặc giao việc, chỉ dòng của người thao tác mang mã yêu cầu và cặp người thực hiện. Những dòng được hệ thống đóng kèm có thời điểm và lý do đóng. Thao tác gửi lại cùng mã, người, lượt và nội dung đọc kết quả cũ. Nếu dữ liệu gửi lại khác hoặc lượt đã có người khác chốt, từ chối ghi.
- DUYET_DONG_THOI đòi hỏi đủ bốn vai trò TRUONG_PHONG, PHAP_CHE, KE_TOAN_TRUONG và TRUONG_PHONG_KE_TOAN trên cùng hợp đồng, đợt và phiên bản. Chỉ tính DONG_Y và lượt TU_DUYET hợp lệ của Trưởng phòng. Một yêu cầu sửa đóng đợt, giữ lịch sử và đưa hồ sơ về thương thảo. Đợt sau tính lại từ đầu. Chỉ chuyển sang ký nháy một lần.
- Khi Văn thư yêu cầu xác nhận lại, ghi quyết định, người xử lý, thời điểm và lý do. Đề xuất mở lượt XAC_NHAN_LAI cho chính Văn thư. Sau trao đổi ngoài ERP, chỉ Văn thư được quyết định lưu hoặc hủy. Hủy hồ sơ kết thúc các lượt còn mở. Muốn lập lại, người lập tạo hồ sơ mới từ đầu.

### Quyền đọc theo loại lượt

- Dùng chỉ mục `(company_id, tai_khoan_nhan_id, nhan_su_nhan_id, hop_dong_id)` để tìm lượt của đúng tài khoản và nhân sự. Khi tài khoản đổi chủ, lịch sử vẫn thuộc cặp cũ. Mỗi lần mở hồ sơ, bản scan, báo cáo AI hoặc liên kết từ chuông đều kiểm tra lại căn cứ đọc.
- Người lập, người được giao đích danh, người ghi ý kiến, người kết luận và người chủ động giao việc được đọc toàn bộ lịch sử và các bản sau của hồ sơ trong cùng công ty. Các lượt cá nhân `CHO_XU_LY`, `DA_XU_LY`, `DA_CHUYEN_GIAO` và `DA_HUY` giữ căn cứ tham gia. Quyền **Đọc toàn bộ hợp đồng** và **Quản lý hợp đồng** cùng mở phạm vi xem toàn công ty theo [quy tắc PC01](../.agents/rules/CONTRACT-MANAGEMENT-RULES.md#quyền-đọc-hợp-đồng).
- Với Pháp chế, từng cấp Kế toán và Văn thư, `CHO_NHOM` chỉ cho đọc tạm khi nhóm còn mở và cặp tài khoản, nhân sự vẫn có quyền của lượt đó. Pháp chế cần cả hai quyền để nhận chung. Chỉ mở xem không tính là tham gia. Ý kiến đã ghi trên hồ sơ xác lập việc tham gia theo `tai_khoan_tao_id` và `nhan_su_tao_id`. Ứng viên chưa hành động luôn chuyển thành `DONG_NHOM` khi đóng nhóm, kể cả lúc hủy. Khi ấy chỉ được đọc tiếp nếu có căn cứ độc lập. [Ví dụ phân công](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#ví-dụ-liên-kết-người-tham-gia-với-hợp-đồng)

### Đối chiếu và giới hạn của năm bảng

- Khi tải bản quét, ghi ID tệp ký nháy và tệp quét vào [nhật ký chung](../prisma/schema.prisma#L562). Chạy AI ngoài giao dịch. Khi nhận báo cáo và khi Văn thư duyệt, khóa hồ sơ, kiểm tra đợt, quyền, ID, phiên bản và SHA-256 của hai đầu vào. Thay tệp phải đối chiếu lại. Chống báo trùng theo báo cáo và tài khoản nhận.
- `tep_luu_tru_id` trỏ tới bản quét BAN_KY chính thức. Nhật ký lưu người và thời điểm xác nhận đã nhận giấy cùng ID báo cáo và các tệp. Phân công nhập dùng lượt NHAP_BAN_QUET. Văn thư nhận theo nhóm, khi giữ kiểm tra lại chuyển thành lượt cá nhân của người giữ. Tệp quét, báo cáo và quyết định không làm tăng số V.

### Căn cứ và điểm cần rà soát

- [Schema ĐNTT](../prisma/schema.prisma#L121) và [tệp ĐNTT](../prisma/schema.prisma#L207) là mẫu cho mã hồ sơ, thời gian, người xử lý và kho tệp. [Bảng nhà cung cấp](../prisma/schema.prisma#L97) thuộc Kế toán. Đề xuất lưu tên và mã số thuế của đối tác trên hợp đồng để dùng được cho cả hợp đồng với khách hàng.
- Dùng [numeric của PostgreSQL](https://www.postgresql.org/docs/current/datatype-numeric.html#DATATYPE-NUMERIC-DECIMAL) để lưu tiền chính xác. Độ dài mã, độ chính xác tiền tệ, các trường cho phép trống ở nháp và danh sách trạng thái cần đối chiếu với mẫu hợp đồng thực tế.
- Cơ sở triển khai gồm [khóa ngoại ghép](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-FK), [chỉ mục duy nhất có điều kiện](https://www.postgresql.org/docs/current/indexes-partial.html), [khóa dòng trong PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS) và [trích đoạn có ngữ cảnh của W3C](https://www.w3.org/TR/annotation-model/#text-quote-selector). Trạng thái ứng viên, cách xác định nhóm, thông tin báo cáo AI và tọa độ JSONB là đề xuất riêng cho PC01.

<a id="so-do-tuan-tu"></a>

## Sơ đồ tuần tự của năm bảng

Ví dụ minh họa **HS-026 · Bảo trì hệ thống mạng** có `hop_dong.id = 101`. Cả bốn bảng còn lại đều có `hop_dong_id = 101` trong cùng công ty. Đọc từ trên xuống. Người dùng thao tác trên ERP, ERP đọc và ghi vào từng bảng. Mũi tên nét đứt là kết quả trả về. Các sơ đồ mô tả thao tác nghiệp vụ, có gộp các lần đọc và ghi lặp lại.

### 1. Từ bản nháp đến lần trình đầu

**Nam · Nhân viên Phòng Hành chính · Người lập kiêm người thương thảo.** Nam trình trực tiếp cho Trần Quốc Huy, Trưởng phòng Hành chính. Hồ sơ có mã trước khi có phiên bản. Ví dụ này dùng Word và tạo PDF riêng để người duyệt luôn nhìn thấy cùng bố cục. Các số tệp và ID dưới đây là dữ liệu minh họa.

```mermaid
sequenceDiagram
    actor N as Người dùng
    participant E as ERP
    participant H as Hồ sơ
    participant T as Tệp
    participant V as Phiên bản
    participant L as Lượt xử lý
    participant Y as Ý kiến
    N->>E: Nam (người lập) tạo hợp đồng từ mẫu Word
    E->>H: Thêm hồ sơ HS-026 ở trạng thái nháp
    H-->>E: Trả về ID hợp đồng 101
    E->>T: Thêm tệp làm việc 500 của hồ sơ 101
    E->>H: Gắn tệp làm việc 500 vào hồ sơ 101
    N->>E: Nam (người lập) trình V0 cho Huy
    E->>T: Lưu thông tin Word 501 và PDF 502
    E->>V: Thêm V0 với hai tệp 501 và 502
    V-->>E: Trả về ID phiên bản 201
    E->>L: Giao Huy (Trưởng phòng Hành chính) duyệt bản 201
    E->>H: Cập nhật bản hiện tại và cấp đang chờ
    E-->>N: Hiện HS-026 đang chờ duyệt V0
```

Nếu người lập thuộc bộ phận thì mở lượt Trưởng bộ phận trước. Khi chính người lập phụ trách cấp duyệt liền sau, vẫn ghi lượt tự duyệt đúng cấp. Tệp 501 và 502 được tham chiếu từ `tep_nguon_id` và `tep_pdf_id` của bản 201.

### 2. Từ ý kiến trên V0 đến thay đổi trên V1

Lê Hoài An, nhân viên Pháp chế được giao thẩm định, ghi nội dung thay thời hạn thanh toán ở Điều 3 từ 15 ngày thành 30 ngày. Sau khi hai cấp Kế toán đã thẩm định, Nam xác nhận toàn bộ chỉnh sửa và nhận PDF đi thương thảo.

```mermaid
sequenceDiagram
    actor N as Người dùng
    participant E as ERP
    participant H as Hồ sơ
    participant T as Tệp
    participant V as Phiên bản
    participant L as Lượt xử lý
    participant Y as Ý kiến
    E->>L: Ghi nhận Huy duyệt, chuyển sang Pháp chế
    N->>E: An (Pháp chế) mở Điều 3 để thẩm định
    E->>L: Kiểm tra người nhận và lượt đang mở
    E->>V: Đọc V0 để tìm đúng tệp PDF 502
    E->>T: Tra khóa lưu trữ của tệp 502
    E-->>N: Hiện đúng PDF của V0
    N->>E: An (Pháp chế) đánh dấu “15 ngày” ở trang 2
    E->>Y: Thêm ý kiến 701 trên bản 201 và tệp 502
    E->>L: Ghi kết luận Pháp chế rồi lần lượt hai cấp Kế toán
    E->>H: Chốt mức 1 ở V0 và chuyển sang thương thảo
    N->>E: Nam xác nhận toàn bộ chỉnh sửa và xuất PDF
    E->>Y: Đọc đủ các sửa đổi trên V0, gồm ý kiến 701
    E->>T: Tạo bản sao Word 503 với hạn 30 ngày và PDF 504
    E->>Y: Ghi đã áp dụng cả nhóm trên V0
    E->>V: Thêm V1 có ID 202, giữ nguyên V0
    E->>L: Ghi CHOT_THUONG_THAO trong cùng đợt
    E->>H: Cập nhật bản hiện tại V1, giữ mốc V0
    E-->>N: Tải PDF 504 của V1
```

Ý kiến 701 vẫn gắn với bản 201 và PDF 502. Nếu đối tác yêu cầu đổi nội dung, Nam sửa trên nháp ERP hoặc tải bản sau thương thảo rồi gửi Pháp chế, Kế toán hoặc cả hai thẩm định lại. Khi gửi thành công với tệp đã đổi, bản mới là V2. Ví dụ tiếp theo minh họa trường hợp đối tác giữ nguyên V1.

### 3. Từ bốn lượt duyệt đến lưu trữ (ký và lưu trữ thuộc các giai đoạn tiếp theo)

Sau khi đối tác giữ nguyên V1, Nam chuyển đồng duyệt. Trần Quốc Huy (Trưởng phòng Hành chính), Lê Hoài An (Pháp chế), Phạm Minh Anh (Kế toán trưởng) và Trần Ngọc Mai (Trưởng phòng Kế toán) duyệt cùng bản trong cùng đợt. Vũ Khánh Linh (Văn thư) phụ trách đối chiếu và lưu trữ.

```mermaid
sequenceDiagram
    actor N as Người dùng
    participant E as ERP
    participant H as Hồ sơ
    participant T as Tệp
    participant V as Phiên bản
    participant L as Lượt xử lý
    participant Y as Ý kiến
    N->>E: Nam (người thương thảo) xác nhận V1 không đổi
    E->>V: Đọc bản 202 và đúng bộ tệp đã trình
    E->>L: Mở đồng thời bốn lượt trên V1
    E->>H: Chuyển hồ sơ sang duyệt đồng thời
    E->>L: Ghi từng kết quả và đếm đúng đợt
    L-->>E: Đủ 4/4 vai trò đồng ý trên V1
    E->>H: Chuyển sang chờ Nam ký nháy
    N->>E: Nam (người lập) ký nháy bằng QR nhân sự
    E->>T: Thêm PDF ký nháy 505 gắn với bản 202
    E->>L: Ghi nhận ký nháy và giao Linh (Văn thư)
    E->>H: Chờ bản quét của hợp đồng giấy
    N->>E: Linh (Văn thư) tải bản quét của hợp đồng đã ký
    E->>T: Thêm bản quét 506, đọc cặp 505 và 506
    E->>T: Lưu báo cáo AI 507 gắn với bản 202
    E->>H: Cập nhật trạng thái chờ Văn thư duyệt lưu
    N->>E: Linh (Văn thư) đối chiếu và xác nhận lưu
    E->>L: Ghi quyết định của Văn thư
    E->>H: Ghi tệp chính thức, thời điểm và trạng thái hoàn thành
```

Nếu một người yêu cầu sửa khi duyệt đồng thời, đóng đợt và quay về thương thảo. Nếu AI phát hiện sai khác sau ký, ba vai trò Pháp chế và Kế toán chỉ nhận thông báo xem báo cáo. Văn thư có thể chờ xác nhận lại, sau đó lưu hoặc hủy. Hồ sơ hủy giữ lịch sử. Tệp 505–507 dùng `phien_ban_da_duyet_id = 202`, không tạo V2.

**Kết quả minh họa.** Một dòng hồ sơ, hai dòng phiên bản, tám dòng tệp (500–507), hai dòng ý kiến và nhiều lượt xử lý. Số tệp này chỉ đúng cho ví dụ chữ ký nháy, quét và báo cáo nêu trên. Một hồ sơ có 10 bản đã trình khác nhau vẫn chỉ có một dòng trong `hop_dong` và 10 dòng trong `phien_ban_hop_dong`.
