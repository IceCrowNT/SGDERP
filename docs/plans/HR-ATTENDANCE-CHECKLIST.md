# Quản lý phép năm, đơn xin nghỉ và báo cáo tháng

Cập nhật **30/12/2026** · **Đã nhập ngày vào làm từ bảng 2026 vào ERP cục bộ. Đã triển khai trang Phép năm và Excel theo quyền riêng trên DB cục bộ. Luồng đơn còn ở bước đề xuất.** [Quy tắc](../../.agents/rules/HR-ATTENDANCE-RULES.md) · [Kế hoạch nhân sự](HR-CHECKLIST.md) · [A. Đặc tả yêu cầu](#a-đặc-tả-yêu-cầu) · [B. Thiết kế kỹ thuật](#b-thiết-kế-kỹ-thuật) · [Kiểm tra file gốc](#doi-chieu-hcns) · [Thiết kế DB](#db-don-nghi)

## A. Đặc tả yêu cầu

**Phạm vi đã duyệt ngày 30/12.** Chỉ làm trang **Nhân sự → Quản lý nghỉ phép** theo ảnh 01. Ai có quyền riêng **Quản lý nghỉ phép** được xem, sửa và xuất Excel trong công ty. Cột **Ngày vào làm** sửa trực tiếp hồ sơ gốc. Người chưa có ngày được cảnh báo và lọc riêng. Chưa đổi danh sách hồ sơ hoặc triển khai đơn, duyệt, thông báo và chấm công.

**Trên sổ phép.** Nhập số ngày nghỉ từng tháng theo bước 0,5. Dự kiến 12 ngày cho người làm liên tục đến cuối năm chọn, cộng 1 ngày mỗi 5 năm. Năm vào làm tính từ tháng đầu nếu vào ngày 1, trường hợp tháng đầu chưa trọn cần đối chiếu. Ô trống khác số 0.

**Mẫu nhập từng lần nghỉ, chờ duyệt.** Bấm ô tháng để mở danh sách từng lần nghỉ. Lần đầu hiện một dòng, mỗi dòng gồm số ngày theo bước 0,5, ngày nghỉ dạng dd/mm trong năm đang xem và ghi chú tùy chọn. Bấm **+ Thêm dòng** khi cần nhập thêm. Đề xuất giữ các lần đã lưu khi mở lại, cho xóa riêng từng dòng. Tổng tháng cập nhật khi sửa. Bấm **Lưu** để ghi các dòng cùng lúc và cập nhật ô tháng. Số tổng lịch sử chưa có chi tiết ngày cần được giữ nguyên, không tự gán ngày hoặc cộng lại khi tách thành từng lần.

**Quy tắc Sao Đỏ đã chốt.** Dùng hết phép năm trước khi tính không lương. Đã dùng gồm tất cả ngày nghỉ đã nhập. Còn lại và Không lương là hai cột chỉ đọc, tính riêng từng người theo [cùng công thức cho trang và Excel](#excel-thang). Nếu chưa đủ dữ liệu, giữ trống hai cột này. Đây là thống kê phục vụ HCNS, chưa tính lương.

<a id="phep-nam"></a>

### A.0. Xem được phép từng người, xuất được báo cáo mỗi tháng

**Mục tiêu mới** là biết từng nhân sự được hưởng bao nhiêu ngày trong năm, đã nghỉ vào tháng nào và còn bao nhiêu. Giữ hai luồng duyệt, bốn hình thức nghỉ và một tệp Excel cuối tháng. Bảng thống kê theo mẫu HCNS thay cho danh sách đơn làm đầu ra chính. Chấm công và lương thuộc giai đoạn sau.

| Nơi sử dụng | Phương án đề xuất |
| --- | --- |
| [Hồ sơ nhân sự](../../src/components/employees/EmployeeManager.tsx) | Dùng lại **Ngày vào làm**. Yêu cầu điền khi tạo hồ sơ đang làm việc hoặc chuyển sang đang làm việc. Hồ sơ cũ vẫn sửa được thông tin khác. Hiện **Thiếu ngày vào làm** hoặc **Chưa đủ căn cứ** khi chưa tính được, phân biệt với 0 ngày. |
| Danh sách nhân sự | Thêm hai cột chỉ đọc **Phép năm [năm]** và **Còn lại** theo quyền. Bấm số còn để xem cách tính và các đơn đã ghi nhận. Trên điện thoại đặt hai số cạnh nhau. |
| Nhân sự → Quản lý nghỉ phép → **Phép năm** | Chọn năm, tìm tên hoặc mã, lọc đơn vị. Mỗi người một dòng, cố định họ tên và ưu tiên tổng phép, đã dùng, còn lại, rồi T1–T12. Bấm tháng để xem các đơn đóng góp. Quay lại giữ bộ lọc. |
| **Đơn xin nghỉ** | Một dòng mỗi mã đơn. Xem hình thức, ngày, số ngày, trạng thái, vòng trình và lịch sử đúng quyền. Người lập xem phép của mình ngay trên đơn. Giữ [các lối vào nhanh](#man-hinh). |

**Dữ liệu khởi đầu.** Đã bổ sung ngày vào làm từ cột D của bảng **BC Nghỉ phép 2026** cho 57/71 hồ sơ đang làm việc và 2/2 hồ sơ đã nghỉ tại ERP cục bộ. Đã nhập T1–T12 cho đúng 57 người đang làm việc đã khớp hồ sơ. Để trống 14 trường hợp còn lại. Không nhập cột T hoặc sao chép số phép và số dư từ Excel. [Kết quả đối chiếu và các trường hợp còn thiếu](#doi-chieu-hcns).

<a id="don-vi-thanh-vien"></a>

#### HCNS theo dõi người ở công ty thành viên · đề xuất chờ duyệt

HCNS quản lý sổ của Xây dựng Sao Đỏ và Petrol Sao Đỏ. Đề xuất một nhánh **Công ty thành viên** với hai đơn vị con để lọc và xuất từng nhóm. Đặt ngang các nhánh đang quản lý, ngoài Phòng HCNS. Khi tổng hợp, tách nhân sự thuộc Tập đoàn khỏi người của các công ty khác do HCNS theo dõi. Báo cáo gộp trình bày ba nhóm như bảng 2026.

- Dùng hồ sơ nhân sự không kèm tài khoản theo [quy tắc HR](../../.agents/rules/HR-RULES.md). Người được cấp quyền Quản lý nghỉ phép nhập ngày theo tháng và ghi chú ngay tại ô, ví dụ “Nghỉ sáng 12/03 theo bảng công Petrol”. Giữ ghi chú cùng người, năm và tháng. Các cột tính phép dùng chung quy tắc của sổ. Không cần tạo đơn thay hay phát thông báo cho người không có tài khoản.
- Cây dùng để nhóm khi quản lý. Giữ riêng thông tin công ty sử dụng lao động và phòng công tác. Nếu chỉ tạo hai phòng con, [tổng quan HR](../../src/lib/hr-overview.ts) sẽ tính cả nhân sự công ty khác vào biên chế hiện tại. [Microsoft Dynamics 365](https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/fin-ops/organization-administration/organizations-organizational-hierarchies?context=%2Fdynamics365%2Fcontext%2Fcommerce) cũng phân biệt công ty với đơn vị hoạt động. Cách nhóm trên là đề xuất riêng cho Sao Đỏ.

<a id="can-cu-phep"></a>

#### Cách tính đề xuất và căn cứ

Ngày vào làm giúp tính thâm niên cho hồ sơ liên tục. Cần biết thêm mức phép áp dụng và thời gian được tính. Đề xuất HCNS xác nhận theo danh sách những người làm việc trong điều kiện bình thường và đủ căn cứ hưởng mức 12 ngày. Hệ thống dùng lại kết quả cho kỳ tiếp theo nếu điều kiện không thay đổi. Không yêu cầu người lập đơn khai các thông tin này.

| Căn cứ | Cách áp dụng khi thiết kế |
| --- | --- |
| [Điều 113–114 Bộ luật Lao động](https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/12/221-vbhn-vpqh.signed.pdf#page=44) | Đủ 12 tháng được 12 ngày làm việc trong điều kiện bình thường. Mức 14 dành cho người chưa thành niên, người khuyết tật hoặc nghề, công việc nặng nhọc, độc hại, nguy hiểm. Mức 16 dành cho nghề, công việc đặc biệt nặng nhọc, độc hại, nguy hiểm. Đủ mỗi 5 năm với cùng người sử dụng lao động được thêm 1 ngày. |
| [Điều 65–66 Nghị định 145/2020/NĐ-CP](https://vanban.chinhphu.vn/?docid=201967&pageid=27160) · [Giải đáp của Bộ Nội vụ](https://chinhsachonline.chinhphu.vn/lam-viec-chua-du-12-thang-tinh-ngay-phep-the-nao-80673.htm) | Chưa đủ 12 tháng tính theo **(mức cơ bản + ngày thâm niên) × số tháng được tính / 12**. Tháng chưa trọn xét tổng ngày làm và ngày nghỉ hưởng lương thuộc khoản 2 Điều 66 đạt từ 50% số ngày làm việc bình thường theo thỏa thuận. Tránh lấy ngày 15 làm mốc chung. |
| [Các khoảng được tính theo Điều 65](https://congbao.chinhphu.vn/tai-ve-van-ban-so-145-2020-nd-cp-32732-33806?format=pdf#page=58) | Ví dụ có thử việc nếu tiếp tục làm, nghỉ thai sản theo chế độ, nghỉ không lương được đồng ý trong giới hạn cộng dồn một tháng mỗi năm. Khi thiếu lịch hoặc có gián đoạn, chuyển pháp nhân, mốc thâm niên giữa năm hay trường hợp đặc thù, HCNS đối chiếu số tháng và thâm niên. Không suy từ chức danh, giới tính hoặc tên Tập đoàn. |

**Ví dụ** còn 5 ngày phép, nghỉ thêm 2 ngày thì còn 3 ngày, không lương bằng 0. Nếu quỹ năm là 12 ngày và đã nghỉ 12,5 ngày thì còn 0 ngày, không lương 0,5 ngày. Sửa giảm tổng đã nghỉ còn 11 ngày thì còn 1 ngày, không lương về 0.

**Các mức đặc thù cần chốt.** Hiện hiển thị quỹ dự kiến cả năm. Đề xuất lưu mốc tính và căn cứ của từng năm khi có đủ dữ liệu. Mức 14 với 5 tháng cho kết quả 70/12 ngày. Bước nhập đơn 0,5 không phải quy tắc làm tròn quyền lợi. Chưa thấy Điều 65–66 quy định cách làm tròn này. Khoản 4 Điều 113 cho phép thỏa thuận nghỉ gộp tối đa 3 năm một lần. Không tự chuyển hoặc xóa số dư khi đổi năm.

<a id="excel-thang"></a>

#### Một file Excel mỗi cuối tháng

HCNS chọn năm và tháng báo cáo rồi bấm **Xuất Excel**. Dùng một trang tính, phân nhóm công ty và phòng như mẫu trong phạm vi được xem. Giữ cả người chưa có đơn. Một dòng gồm STT, họ tên, chức danh, ngày vào làm, phép được hưởng (E), T1–T12 (F–Q), tổng đã nghỉ (R), còn lại (S), nghỉ không lương (T) và ghi chú. Cột mã nhân sự dùng để đối chiếu. Không đưa lý do và ý kiến riêng vào báo cáo.

- **R (Đã dùng)** cộng các tháng có số liệu đến tháng chọn. Khi có đủ E và R, **S (Còn lại) = max(0, E − R)** và **T (Không lương) = max(0, R − E)**. Không bù phép giữa các nhân sự. Quỹ chưa xác định hoặc chưa có tháng nào ghi nhận thì để trống S và T. Khi người dùng sửa ngày vào làm hoặc ô tháng, tính lại từ nguồn.
- Trên trang, tính cho T1–T12. Trên Excel, để trống các tháng sau tháng chọn và tính lại cả R, S, T đến đúng mốc. Ví dụ đã dùng hết 12 ngày vào tháng 9 và nghỉ thêm 1 ngày tháng 10 thì báo cáo tháng 9 có T bằng 0, báo cáo tháng 10 có T bằng 1.
- Khi triển khai đơn, ngày nghỉ qua tháng hoặc năm được phân bổ trong lượt kiểm tra HCNS hiện có. Ví dụ nghỉ 2,5 ngày qua tháng 12 và tháng 1, HCNS điền 1,5 ngày tháng 12, hệ thống gợi ý 1 ngày tháng 1. Mỗi kỳ chỉ cộng phần tương ứng. Không tự chia đều hoặc chặn đơn vượt số dư.
- Có thể xuất lại khi có đơn duyệt muộn theo tháng nghỉ. Báo cáo ghi thời điểm xuất. Ngày duyệt không quyết định tháng tính phép.

### A.1. Đơn xin nghỉ tối giản

**Giai đoạn sau, chưa triển khai.** Hoàn thiện sổ trước. Tiếp theo làm luồng duyệt nhiều bước cho hai nhóm người lập ở dưới. Sau khi duyệt đủ cấp, ngày nghỉ được cộng theo tháng nghỉ và vẫn cho nhập tay. Khi mở ô tháng, đề xuất hiển thị riêng **Nhập tay**, **Từ đơn đã duyệt** và **Tổng**. Chỉ sửa phần nhập tay. Ví dụ tháng đã nhập 1 ngày, thêm đơn hoàn thành 1,5 ngày thì tổng là 2,5. Sửa phần tay xuống 0,5 thì tổng là 2 ngày.

**Yêu cầu ngày 29/12.** Người lập chọn hình thức, nhập số ngày theo bước 0,5 và ghi lý do bằng văn bản. Đơn nhân viên có ba lượt duyệt và một lượt kiểm tra. Đơn trưởng phòng có hai lượt duyệt và một lượt kiểm tra. Mọi từ chối đều trả về người lập.

<a id="man-hinh"></a>

#### Ba ảnh đề xuất để duyệt giao diện

Mẫu máy tính trong `outputs/man-hinh-nghi-phep-20261230/` dùng chung khung [Nhân sự](HR-CHECKLIST.md#tổng-quan-phân-hệ-nhân-sự--18112026) và [bố cục danh sách và chi tiết](INFORMATION-ARCHITECTURE-CHECKLIST.md). Các con số nghỉ phép và tên trong ảnh là ví dụ minh họa. Đã duyệt ảnh 01 và bổ sung cột ngày vào làm.

| Ảnh cục bộ | Tác vụ cần xem |
| --- | --- |
| `01-phep-nam.png` | HCNS theo dõi cả 12 tháng, phân biệt hồ sơ thiếu ngày vào làm với hết phép và chọn tháng để xuất Excel. |
| `02-kiem-tra-don.png` | HCNS chọn đơn trong danh sách bên trái, xem số còn, số dự kiến, lượt đang xử lý và xác nhận hoặc trả đơn ở bên phải. |
| `03-lap-don.png` | Nhân viên xin 0,5 ngày, bỏ qua buổi, xem số phép dự kiến và người duyệt trước khi gửi. |

Mở **Xin nghỉ** từ Truy cập nhanh trên Bàn làm việc. Mở đơn đã lập từ **Tôi đang theo dõi**, đơn đến lượt từ **Cần tôi xử lý** hoặc chuông. Mỗi đường dẫn mở đúng đơn và vai trò hiện tại. Trên máy tính, nội dung và thao tác nằm bên trái, tiến trình theo đúng luồng ở bên phải. Trên điện thoại, phần cần xử lý đứng trước tiến trình.

| Người mở | Nội dung và hành động |
| --- | --- |
| Người lập | Họ tên và đơn vị tự điền. Chỉ nhập bốn mục bên dưới. Xem tóm tắt và bấm **Gửi đơn**. |
| HCNS kiểm tra | Xem nội dung đã gửi, số ngày, thông tin trùng ngày và số phép còn nếu cần. **Xác nhận số ngày** hoặc **Từ chối**. |
| Người duyệt | Đọc đơn, kết quả kiểm tra nếu đã có và lượt đang chờ. **Duyệt** hoặc **Từ chối**. |
| Người lập nhận lại | Thấy ai trả, ở lượt nào và ý kiến nếu có. Sửa trên chính đơn, xem lại bản đã gửi và bấm **Gửi lại**. |
| Người xem kết quả | Đơn hoàn thành hiển thị kết quả và lịch sử theo vòng. Không còn thao tác duyệt của lượt cũ. |

**Bốn mục người lập điền**

| Mục | Cách nhập |
| --- | --- |
| Hình thức nghỉ | Chọn một trong bốn lựa chọn hiển thị sẵn. Dùng đúng các tên **Nghỉ tự do không lương**, **Nghỉ phép năm**, **Nghỉ thai sản**, **Nghỉ hưởng lương**. Hai lựa chọn đầu cùng trừ phép năm trước. Không chọn trực tiếp số ngày không lương. |
| Số ngày nghỉ | Gõ số ngày hoặc bấm nhanh **0,5** · **1** · **1,5** · **2**. Vẫn nhập được 2,5 và các bội số dương khác của 0,5. Nhận dấu phẩy hoặc dấu chấm. |
| Ngày nghỉ | Chọn một ngày hoặc khoảng ngày theo A.2. Có thể bỏ trống buổi. Không cần nhập giờ. |
| Lý do | Nhập văn bản tự do, bản mẫu cho phép để trống. Hình thức nghỉ do người lập chọn, không suy từ nội dung lý do. |

Dòng tóm tắt cập nhật theo dữ liệu đang nhập. Bấm **Gửi đơn** một lần. Mẫu cục bộ `outputs/don-xin-nghi-20261229/don-xin-nghi.html` minh họa hai luồng với dữ liệu giả định, chưa kết nối sổ phép.

<a id="luong-duyet"></a>

#### Hai luồng theo yêu cầu, chưa triển khai

| Bước | Nhân viên lập đơn | Trưởng phòng lập đơn |
| --- | --- | --- |
| Gửi đơn | Chuyển Trưởng phòng đơn vị lập | Chuyển thẳng nhân viên HCNS có quyền kiểm tra |
| Trưởng phòng đơn vị lập | Duyệt và chuyển HCNS | Không có lượt này |
| Nhân viên HCNS có quyền kiểm tra | Kiểm tra và xác nhận số ngày nghỉ | Kiểm tra và xác nhận số ngày nghỉ |
| Trưởng phòng HCNS | Duyệt và chuyển Phó Tổng giám đốc | Duyệt và chuyển Tổng giám đốc |
| Duyệt cuối | Phó Tổng giám đốc | Tổng giám đốc |
| Kết quả khi duyệt cuối | Hoàn thành và báo người lập | Hoàn thành và báo người lập |

```mermaid
flowchart TD
    A([Người lập gửi đơn]) --> B{Người lập là trưởng phòng?}
    B -->|Không| C[Trưởng phòng đơn vị lập duyệt]
    B -->|Có| D[Nhân viên HCNS kiểm tra ngày nghỉ]
    C -->|Duyệt| D
    D -->|Xác nhận số ngày| E[Trưởng phòng HCNS duyệt]
    E -->|Duyệt đơn nhân viên| F[Phó Tổng giám đốc duyệt]
    E -->|Duyệt đơn trưởng phòng| G[Tổng giám đốc duyệt]
    F -->|Duyệt| H([Hoàn thành])
    G -->|Duyệt| H
    C -->|Từ chối| R[Trả về người lập]
    D -->|Từ chối| R
    E -->|Từ chối| R
    F -->|Từ chối| R
    G -->|Từ chối| R
```

**Quy tắc từ chối đã xác định.** Ở cả hai luồng, người kiểm tra hoặc người duyệt chọn **Từ chối** thì đơn trở về bước người lập, kể cả khi đã đến cấp duyệt cuối. Đơn chờ người lập xử lý, chưa ghi nhận nghỉ hay trừ phép.

**Đề xuất sửa và gửi lại.** Dùng một thao tác **Từ chối** kèm ô ý kiến. Người lập xem bước trả, người trả và ý kiến trên đơn, chỉnh sửa rồi **Gửi lại** cùng mã. Mỗi lần gửi lại mở một vòng mới từ bước đầu của luồng tương ứng. Đơn nhân viên trở lại Trưởng phòng, đơn trưởng phòng trở lại nhân viên HCNS. Giữ các kết quả cũ trong lịch sử để đối chiếu. Cách này giúp các cấp duyệt cùng một phiên bản, đổi lại phải duyệt lại cả khi chỉ sửa diễn giải. Tham chiếu [cách trình lại Đề nghị thanh toán](../../.agents/rules/ACCOUNTING-REQUESTS-RULES.md).

#### Đề xuất giao việc

- **Người lập** mở **Xin nghỉ** từ Truy cập nhanh, theo dõi đơn đã gửi tại **Tôi đang theo dõi** và nhận đơn bị từ chối tại **Cần tôi xử lý**. ERP chọn luồng theo cơ cấu mà không thêm trường cho người lập.
- **Trưởng phòng và trưởng bộ phận.** Đề xuất xác định trưởng phòng theo người phụ trách phòng trong cơ cấu. Ví dụ, trưởng bộ phận CSKH vẫn gửi Trưởng phòng Kinh doanh, còn Trưởng phòng Kinh doanh gửi thẳng HCNS. Việc kiêm nhiệm ngoài phòng công tác và chức danh tương đương trưởng phòng còn chờ xác nhận.
- **Nhân viên HCNS** kiểm tra ngày nghỉ trên cùng đơn, chọn **Xác nhận số ngày** hoặc **Từ chối**. Các cấp duyệt chọn **Duyệt** hoặc **Từ chối**. Hộp việc và chuông mở đúng lượt hiện hành.
- **Thẩm quyền duyệt cuối.** Đề xuất cấp hai quyền độc lập theo hai luồng. Người chỉ có quyền của Phó Tổng giám đốc không nhận đơn dành cho Tổng giám đốc và ngược lại. Khi nhiều tài khoản cùng có quyền ở một bước, đề xuất quyết định hợp lệ đầu tiên đóng lượt đó.
- **Kiêm nhiệm.** Theo [quy tắc phân quyền chung](../../.agents/rules/ROLE-MANAGEMENT-RULES.md), người lập đủ điều kiện xử lý vẫn nhận đúng lượt. Khi chính Trưởng phòng HCNS lập đơn, nhân viên HCNS kiểm tra trước, sau đó người lập thực hiện riêng lượt Trưởng phòng HCNS rồi trình Tổng giám đốc. Không tự bỏ lượt hoặc tự duyệt.

### A.2. Cách chọn ngày và kiểm tra số ngày

**Đề xuất dùng số ngày để điều chỉnh biểu mẫu.** 0,5 là nửa ngày công. Số ngày cho biết nghỉ bao lâu. Ngày và buổi cho biết nghỉ khi nào.

| Số ngày nhập | Người lập chọn | Ví dụ trên đơn |
| --- | --- | --- |
| 0,5 | Chọn một ngày. Có thể bấm **+ Ghi buổi** rồi chọn **Sáng** hoặc **Chiều**. Bỏ qua vẫn gửi được. | 05/01/2027 · 0,5 ngày · Chưa ghi buổi |
| 1 | Chọn một ngày. Ẩn lựa chọn buổi và ngày kết thúc. | 05/01/2027 · 1 ngày |
| 1,5 | Hiện **Từ ngày** và **Đến ngày** trong cùng mục. Nếu cần, ghi rõ **Chiều ngày đầu** hoặc **Sáng ngày cuối** cho kỳ nghỉ liên tục. | 05–06/01/2027 · 1,5 ngày. Nếu chọn chiều ngày đầu thì nghỉ chiều 05 và cả ngày 06 theo lịch làm đủ hai ngày. |
| 2 trở lên | Chọn ngày đầu và cuối. Với số lẻ 0,5, giữ tùy chọn ghi buổi như trên. | 08–11/01/2027 · 2,5 ngày theo số người lập nhập |

Để hỗ trợ một ngày công chia làm hai nửa ngày khác nhau, đề xuất có thể mở **Chọn khoảng ngày** khi nhập 1. Giữ lựa chọn này gọn dưới mục ngày. Khi đổi số ngày, giữ ngày đầu, không gửi kèm ngày cuối hoặc buổi cũ đã ẩn. Nếu đã chọn một khoảng rồi đổi về một ngày, để người lập nhìn thấy ngày còn lại trong tóm tắt.

**Vì sao không tự cộng số ngày để suy ngày cuối?** Theo [cẩm nang nội bộ, mục 6](../strategy/DOI-CHIEU-CAM-NANG-HOI-NHAP-VA-CO-CAU.md#6-các-thông-tin-vận-hành-khác), văn phòng làm đến sáng thứ Bảy, Ban QLDA/công trường làm hết thứ Bảy. Nếu lịch này còn áp dụng và không có lễ hoặc đổi ca, từ thứ Sáu 08/01 đến thứ Hai 11/01/2027 có thể tương ứng 2,5 ngày văn phòng hoặc 3 ngày Ban QLDA. Khoảng ngày riêng giúp giữ đúng cả thời gian vắng và số ngày đề nghị. HCNS xác minh lịch trong lượt kiểm tra sẵn có.

**Cách HCNS đối chiếu đề xuất**

- Hiện sẵn số ngày người lập nhập. Nếu khớp, chỉ cần **Xác nhận số ngày**. Nếu cần sửa, chọn **Từ chối** để trả về người lập, giữ nguyên bản đã gửi. Không yêu cầu nhập lại số ngày đã đúng.
- Với nghỉ phép năm và nghỉ tự do không lương, hiển thị dự kiến còn lại và phần vượt phép nếu duyệt. Dùng chung quy tắc trừ phép của sổ. Nếu chưa đủ dữ liệu, ghi rõ lý do. Theo dõi thai sản và nghỉ hưởng lương riêng, không cộng vào T1–T12.
- Nếu ngày giao nhau, hiện **Có đơn cùng ngày** và dẫn tới đơn liên quan trong phạm vi được xem. Khi thiếu buổi, chưa đủ căn cứ kết luận trùng buổi. Với 1,5 ngày chưa ghi buổi, cũng chưa biết nửa ngày rơi vào ngày đầu hay cuối. Không tự chọn buổi, tự chặn, tự đổi loại hoặc tự chia đều số ngày qua hai tháng.
- Sau duyệt cuối, đưa vào thống kê theo hình thức và tháng nghỉ đúng một lần. Đơn chờ hoặc bị trả về chưa trừ phép. Nếu nhiều đơn cùng người, hiển thị lại số còn mới nhất khi xử lý.

### A.3. Phạm vi và căn cứ

- **Đã xác định.** Có bốn hình thức nghỉ, trong đó phép năm và nghỉ hưởng lương là hai lựa chọn riêng. Hai luồng phân theo người lập như ở [A.1](#luong-duyet). Đề xuất dùng chung một mẫu cho cả bốn hình thức. Chưa có quyết định về tác động công của từng hình thức.
- **Cần xác nhận cho giai đoạn sau.** Mức phép đặc thù, cách xử lý tháng lẻ, nghỉ gộp, phân bổ qua kỳ và cách hiển thị các hình thức trên đơn để người lập hiểu đúng quy tắc dùng hết phép trước.
- **Còn mở cho đơn.** Chọn ngày, buổi tùy chọn, nhận diện trưởng phòng, quyền Tổng giám đốc, cách gửi lại, nghỉ hồi tố, rút hoặc hủy sau duyệt. Khi bổ sung nguồn từ đơn, cần thống nhất mốc ngừng ghi trùng với [quy trình cũ](../strategy/DOI-CHIEU-CAM-NANG-HOI-NHAP-VA-CO-CAU.md#4-ranh-giới-tính-năng-1office-và-sdg-erp).

- **Giai đoạn ngày công theo yêu cầu 09/12.** Bảng tháng có một hàng mỗi người, một ô mỗi ngày. Nhân viên xem công cá nhân. HCNS đối chiếu nguồn, điều chỉnh và chốt kỳ trong phạm vi được cấp. Khi đã xác minh lịch làm việc, ngày lễ, nguồn chấm công và chính sách, dùng loại nghỉ chuẩn hóa để tính tác động tự động. Phân biệt phép đã dùng, ngày thực làm và công hưởng lương. Giữ lý do diễn giải riêng. Chưa suy công từ việc thiếu đơn, chưa mặc định 26 công hoặc tự động tính lương.
- **Tham chiếu.** [Odoo 19](https://www.odoo.com/documentation/19.0/applications/hr/time_off/request_time_off.html) minh họa điền sẵn người lập và chọn ngày, buổi. [GOV.UK Design System](https://design-system.service.gov.uk/components/radios/#conditionally-revealing-a-related-question) hướng dẫn chỉ hiện câu hỏi liên quan khi cần. [Power Automate](https://learn.microsoft.com/en-us/power-automate/set-up-sequential-approvals) minh họa duyệt phép tuần tự và có [lựa chọn một người phản hồi trong nhóm](https://learn.microsoft.com/en-us/power-automate/get-started-approvals). Đây là cách làm tham khảo. Hai luồng, cách trả về người lập và bước nhập 0,5 ngày do Sao Đỏ yêu cầu. Bỏ qua buổi là phương án đề xuất riêng.
- **AI để sau.** Dùng phép tính và đối chiếu mã cho bản đầu. [Trợ lý hiện có](../../.agents/rules/AI-ASSISTANT-RULES.md#quyền-dữ-liệu-và-vận-hành) có thể hỗ trợ HCNS tóm tắt những dòng cần rà từ tệp được phép đọc. Cần thêm công cụ riêng nếu muốn dò sổ phép trong ERP. Không giao AI chọn người, xác lập quyền lợi hoặc duyệt đơn.

### A.4. Tiêu chí nghiệm thu dự kiến

| Mã | Kết quả cần xác minh khi triển khai |
| --- | --- |
| PN-01 | Tái sử dụng ngày vào làm, phân biệt thiếu dữ liệu với hết phép. Xem được căn cứ và năm tính. Sửa hồ sơ không làm thay đổi kết quả lịch sử. |
| PN-02 | Hai cột danh sách khớp bảng năm cùng mốc và cùng phạm vi. Truy về đơn từ ô tháng, giữ bộ lọc. Trên điện thoại xem được tổng và tháng chọn. |
| PN-03 | Phép còn lại và không lương đều không âm. Chỉ phần vượt tính không lương. Kiểm tra sửa giảm, nửa ngày, thiếu dữ liệu và xuất đến tháng trước khi vượt. |
| PN-04 | Giai đoạn sau cộng ngày nhập tay và đơn hoàn thành. Sửa hoặc xóa phần tay giữ nguyên phần từ đơn. Đơn chờ, bị trả hoặc duyệt lặp không cộng thêm. |
| XL-01 | HCNS đúng quyền tải một tệp cho tháng chọn. Mỗi người một dòng đúng đơn vị, có cả người chưa nghỉ. Giữ cột E–T, đến tháng nào cộng đến tháng đó. |
| XL-02 | Chỉ cộng phần đã hoàn thành của vòng cuối, đúng loại và kỳ. Không nhân đôi sau khi gửi lại. Đơn qua năm tách đúng hai quỹ. Xuất lại sau duyệt muộn cho kết quả đúng. |
| NP-01 | Đơn nhân viên qua Trưởng phòng, HCNS kiểm tra, Trưởng phòng HCNS và Phó Tổng giám đốc. Đơn trưởng phòng bắt đầu ở HCNS, qua Trưởng phòng HCNS và kết thúc khi Tổng giám đốc duyệt. |
| NP-02 | Chọn đủ bốn hình thức, nhập đúng bước 0,5 và giữ số ngày khai. Gửi được khi bỏ trống buổi. Hiện số dư cho hai hình thức dùng quỹ phép. Phân biệt ngày giao nhau với trùng buổi. |
| NP-03 | Đúng quyền từng luồng, thao tác lặp không chuyển hai bước. Từ chối ở mọi lượt đưa đơn về đúng người lập. Lưu được lịch sử từng vòng khi sửa và gửi lại. |
| NP-04 | Hộp việc và chuông mở đúng đơn. Hết lượt thì dừng báo cần xử lý. Chỉ đơn hoàn thành ghi nhận nghỉ một lần. |

| Mã | Ngày công ở giai đoạn sau |
| --- | --- |
| NC-01 | Xem công theo người, tháng và ngày, phân biệt chưa xác nhận với 0 công. |
| NC-02 | Tính tác động đúng lịch, loại nghỉ, buổi, lễ, cuối tuần và đơn qua tháng. |
| NC-03 | Đơn có hiệu lực cập nhật đúng công, không trừ lặp với dữ liệu đã ghi vắng. |
| NC-04 | Xử lý đơn trùng, thay đổi, hủy và điều chỉnh kỳ đã chốt có lịch sử. |
| NC-05 | Phân quyền cá nhân, phòng và công ty. Không lộ lý do riêng tư trên lịch chung hoặc chuông. |

## B. Thiết kế kỹ thuật

### B.1. Hiện trạng và lựa chọn

<a id="doi-chieu-hcns"></a>

#### Đối chiếu ngày 30/12/2026

Nguồn cục bộ `BC_Nghi_Phep Các Năm.xlsx`, ba bảng phân nhóm Tập đoàn, Xây dựng và Petrol. Đếm dòng có họ tên và thông tin nhân sự, bỏ tiêu đề đơn vị. Cột D gồm cả ngày Excel và chuỗi ngày/tháng/năm. Số công thức tính theo dòng người, gồm công thức dùng chung. Các số bên dưới dựa trên giá trị lưu trong file lúc nhận.

| Năm | Dòng người | D đọc được | E công thức / số điền trực tiếp | R có công thức | Phát hiện |
| --- | ---: | ---: | ---: | ---: | --- |
| 2025 | 77 | 76 | 57 / 20 | 60 | D48 sai năm. Một số ô tháng ở dạng chữ. Thiếu tổng ở cả dòng có số nghỉ. |
| 2026 | 79 | 78 | 57 / 22 | 79 | D48 trống. R khớp tổng F–Q, S khớp E trừ R ở cả 79 dòng. Tổng R là 300,5 ngày trên toàn file năm này. Có 5 số dư âm. T59 tham chiếu S59 nên ra −1. |
| 2027 | 76 | 75 | 56 / 20 | 0 | D47 sai năm. F–Q và R trống. S vẫn tham chiếu E và R. Chưa thể dùng như bảng đã tính hoàn chỉnh. |

- Công thức E dùng mức 12, `DATEDIF` và `TODAY()`. Ngày mở tệp có thể làm thay đổi kết quả của năm khác. Nhánh trừ một năm trước ngày kỷ niệm cũng có thể bỏ sót mốc đã đủ 5 năm. Một số mức điền trực tiếp chưa rõ căn cứ. Các ghi chú ngày nghỉ trong ô thiếu mã đơn và lịch sử duyệt. Không sao chép công thức hoặc biến các ô tổng thành đơn giả.
- [Schema nhân sự](../../prisma/schema.prisma) đã có `ngay_vao_lam` kiểu ngày, cho phép trống. [Biểu mẫu](../../src/components/employees/EmployeeManager.tsx) và [kiểm tra dữ liệu](../../src/lib/validations/user.ts) đã hỗ trợ trường này. Trước khi nhập, cả 71 ACTIVE và 2 LEFT trên DB cục bộ đều thiếu ngày. Không dùng ngày chốt danh sách, ngày sinh hay thời điểm tạo hồ sơ thay thế.
- Đối chiếu cột B theo tên giữ dấu, chuẩn hóa Unicode, chữ hoa/thường và khoảng trắng. Rà cả đơn vị và chức danh. Ghép một dòng nguồn với một hồ sơ, kiểm tra lại mã và ID trong công ty theo [quy tắc định danh](HR-CHECKLIST.md#thiết-kế-db-cần-giữ). Hai trường hợp khác ngày giữa các năm dùng D61 và D75 của năm 2026. Không lấy ngày từ 2025, 2027 hoặc ngày chốt danh sách.
- Đã nhập 59 ngày khớp tên duy nhất trong nhóm Tập đoàn. Rà lại 14 hồ sơ ACTIVE còn thiếu, bảng 2026 có 5 ngày gợi ý gồm 4 cách ghi tên khác và 1 trường hợp khác đơn vị. Cả 5 ngày đều lặp lại trong bảng 2025 và 2027. Ô D48 trống. 8 trường hợp còn lại chưa có dòng đủ căn cứ ghép.
- Đối chiếu thêm bản lưu hồ sơ 14/10/2026, cột AI. Trong 5 ngày gợi ý có 2 ngày khớp, 3 ngày khác. Riêng trường hợp D48 có ngày ở hồ sơ cũ. Danh sách ngày 26/10 chỉ có ngày sinh, không dùng ngày hết thử việc để suy ngày vào làm. Cả 57 ngày của người đang làm việc trong ERP đều khớp bảng 2026. Khi so theo tên với bản 14/10 có 23 ngày trùng, 26 ngày khác (13 cặp nghi đảo ngày và tháng), 8 chưa ghép được. Khi nghi đảo ngày và tháng, ưu tiên tệp chấm công hiện tại. Trong bộ tệp hiện có, dùng cột D của bảng BC Nghỉ phép 2026 làm mốc theo chỉ định trước đó. Bản xuất ERP T12 đầy đủ khớp 57 ngày đã nhập, gồm 13 cặp nghi đảo. Bản xuất là kết quả từ ERP, không phải nguồn độc lập. Chưa sửa DB khi rà soát.
- Bảng 2026 có 4 người thuộc Xây dựng ở dòng 85–88 với 26 ngày nghỉ và 5 người thuộc Petrol ở dòng 90–94 với 5 ngày. Tổng F–Q khớp R từng dòng, cả 9 đều có ngày vào làm. So tên với ERP có 8 tên chưa trùng, riêng dòng 94 trùng tên với SDG-020 ở Tài chính – Kế toán. Cần xác định có cùng người và đúng đơn vị trước khi nhập, tránh tạo trùng hoặc chuyển nhầm hồ sơ.

#### Nền tảng hiện có

Trước mốc này [schema](../../prisma/schema.prisma) chưa có sổ phép, lịch công nhân sự hoặc đơn nghỉ chuyên biệt. Lịch tính hạn Hợp đồng có mục đích riêng. [Quy trình chung](../../src/lib/workflow-diagram.ts) có trường văn bản và tháng, hỗ trợ giao đích danh hoặc cho người phụ trách đơn vị hiện tại. Để dùng cho đơn phép cần bổ sung trường ngày nghỉ, cách giao theo nhóm quyền và cách tìm trưởng phòng khác theo cơ cấu.

Đề xuất đơn riêng trong Nhân sự dùng chung hai luồng, tham khảo cách [Đề nghị thanh toán](../../.agents/rules/ACCOUNTING-REQUESTS-RULES.md) kết hợp cơ cấu với quyền nghiệp vụ. Dùng Hộp việc, lịch sử hoạt động và chuông chung. Tránh vận hành hai nguồn trạng thái cho một đơn. Đánh đổi là khi đổi thứ tự duyệt cần sửa logic. [Cách phân biệt phòng và bộ phận của Hợp đồng](../../src/lib/contract-approval.ts) là tiền lệ để đối chiếu, giữ [ranh giới phân hệ](MODULE-BOUNDARIES-CHECKLIST.md).

<a id="db-don-nghi"></a>

### B.2. Thiết kế DB cần giữ

**Bản một trang** dùng `chung.phep_nam_nhan_su` với khóa duy nhất `company_id, nam, employee_id` và khóa ngoại cùng công ty. `theo_thang` lưu số ngày từng tháng do HCNS nhập hoặc đã nhập từ bảng 2026. Giữ cột cũ `khong_luong` để bảo toàn schema, ứng dụng không đọc hoặc ghi cột này. [Hàm tính chung](../../src/lib/annual-leave.ts) dùng cho [sổ](../../src/lib/annual-leave-server.ts) và [Excel](../../src/app/api/hr/leave/route.ts). [Thao tác lưu](../../src/actions/annual-leave.ts) chỉ nhận ngày vào làm hoặc ô tháng, có khóa HR, kiểm tra quyền, phiên bản và nhật ký.

**Mở rộng dự kiến cho công ty thành viên.** Giữ phạm vi bảo mật theo `company_id` của phiên. Đề xuất nhận diện riêng công ty sử dụng lao động trên hồ sơ, có thể hiển thị nhánh nhóm trên bộ lọc mà không đổi phòng công tác. Dùng lại sổ theo người và năm, tách ghi chú theo tháng khỏi số ngày để phép cộng vẫn dùng dữ liệu số. Khi có nhu cầu đăng nhập, phân quyền độc lập theo công ty, cần thiết kế lại quyền HCNS liên công ty trước khi tách phạm vi. Chưa thay schema hoặc cấp quyền.

**Đề xuất cho giai đoạn có đơn.** Giữ bảng sổ hiện tại, thêm đơn xin nghỉ và lượt xử lý để truy lại từng vòng duyệt. Các trường bổ sung về căn cứ tính mức phép là đề xuất cho giai đoạn xác minh quyền lợi, độc lập với việc cộng ngày từ đơn.

Hai cột **Phép năm** và **Còn lại** là kết quả hiển thị. Ghi hai số trực tiếp vào `nhan_su` sẽ phải ghi đè khi đổi năm và dễ lệch giữa danh sách, đơn và báo cáo. Đề xuất dùng chung một truy vấn tổng hợp theo công ty, người, năm và tháng giới hạn. Chi phí là phải cộng dữ liệu lúc đọc. Với quy mô hiện tại, chưa cần bảng tổng hợp phụ hay 12 cột vật lý T1–T12. Tham khảo [Odoo về cấp phép](https://www.odoo.com/documentation/19.0/applications/hr/time_off/allocations.html) và [quản lý đơn](https://www.odoo.com/documentation/19.0/applications/hr/time_off/management.html). Cấu trúc ba bảng là lựa chọn của dự án.

```mermaid
flowchart LR
    NS["chung.nhan_su"] -->|1 tới N| D["Mới · don_nghi_phep"]
    NS -->|1 tới N| P["Dùng lại · phep_nam_nhan_su"]
    P -.->|Số ngày nhập tay theo kỳ| K["Tính khi xem · Thống kê và Excel"]
    D -.->|Đơn hoàn thành| K
    L -.->|Phân bổ của vòng cuối| K
    PB["chung.phong_ban"] -->|Đơn vị và phòng| D
    TK["chung.tai_khoan"] -->|Tài khoản lập| D
    D -->|1 tới N| L["Mới · luot_xu_ly_don_nghi"]
    TK -->|Đề xuất khi bổ sung căn cứ| P
    TK -->|Tài khoản xử lý| L
    D -->|1 tới N| TB["Mở rộng · thong_bao_cong_viec"]
    D -.->|Mã đơn và sự kiện| LS["Dùng lại · nhat_ky_hoat_dong"]
    Q["Dùng lại · quyen và vai_tro"] -.->|Kiểm tra quyền khi nhận lượt| L
```

Đường liền đi từ bản ghi được tham chiếu đến bảng có khóa ngoại. Nét đứt chỉ quan hệ nghiệp vụ. Cả ba bảng đều có `id` số nguyên tự tăng làm khóa chính và `company_id` liên kết công ty. Các liên kết đơn vị, người, tài khoản và đơn dùng khóa ngoại kép với `company_id`, giữ lịch sử bằng `Restrict`. Dấu `?` chỉ dữ liệu có thể trống. Tên và kiểu dưới đây là đề xuất.

#### 1. `chung.phep_nam_nhan_su` · giữ sổ hiện có, đề xuất bổ sung căn cứ

| Cột đề xuất | Kiểu | Vai trò |
| --- | --- | --- |
| `employee_id`, `nam` | int | Giữ khóa duy nhất hiện có `(company_id, nam, employee_id)`. |
| `theo_thang` | jsonb | Giữ riêng phần nhập tay và dữ liệu đầu kỳ. Không ghi tổng gồm cả đơn vào ô này. |
| `ngay_vao_lam`, `ngay_tinh` | date | Bản ghi ngày vào làm đã kiểm và mốc xác định quyền lợi của năm. Không dùng ngày mở màn hình để tính lại năm cũ. |
| `muc_co_ban`, `ngay_tham_nien`, `so_thang_tinh` | smallint | Căn cứ 12, 14 hoặc 16, số ngày tăng thêm từ các mốc đã đủ và 0–12 tháng được tính. Với hồ sơ liên tục dùng số năm đã hoàn thành tại mốc tính chia 5 lấy phần nguyên. Kiểm tra cả ngày và tháng kỷ niệm, kể cả ca 29/02. |
| `so_ngay_duoc_huong?`, `trang_thai`, `ghi_chu?` | numeric, varchar, text | Mức dùng cho năm theo chính sách được chốt, phân biệt dự kiến và đã xác định. Giữ các thành phần của phép chia để đối chiếu phần lẻ. Điều chỉnh có căn cứ và lịch sử. Không dùng số nửa ngày nguyên cho quyền lợi năm. |
| `account_id`, `created_at`, `updated_at` | int, timestamptz | Người cập nhật và thời điểm. Ghi thay đổi qua nhật ký theo quyền. |

- **Tạo và rà sổ.** Chọn năm, lấy nhân sự đủ căn cứ, tính gợi ý theo [A.0](#can-cu-phep). Hồ sơ chưa đủ căn cứ vẫn có dòng hiển thị từ danh sách HR. Chưa có sổ thì số được hưởng và số còn để trống. Giữ số đã nghỉ có nguồn nếu có. Thay đổi hồ sơ chỉ gợi ý xem lại kỳ liên quan. Việc mở lại hoặc tạo lại một năm không ghi đè điều chỉnh đã xác nhận. Khi HCNS sửa sổ, kiểm tra phiên bản, lưu mức và căn cứ thay đổi trong cùng giao dịch với nhật ký.
- **Thông tin HR.** Giữ `nhan_su.ngay_vao_lam` cho phép trống ở DB trong giai đoạn bổ sung dữ liệu. Nếu chốt yêu cầu ngày khi tạo hoặc chuyển sang ACTIVE thì áp dụng đồng nhất ở form, máy chủ, [chat](../../src/actions/ai-hr-write.ts) và [3D](../../src/components/office-3d/building/ObjectEditDialog.tsx). [Khi sửa](../../src/lib/hr-mutations.ts), phân biệt không truyền ngày với xóa có chủ đích. Kiểm tra quyền và mã nhân sự cùng công ty.
- **Giới hạn bản đầu.** Đề xuất dùng phép của chính năm nghỉ. Nếu có thỏa thuận nghỉ gộp, cần xác định năm nguồn, số dùng và hạn của từng phần trước khi tự động phân bổ. Chưa coi toàn bộ phần dư là nguồn năm tiếp theo.

#### 2. `chung.don_nghi_phep` · một dòng cho mỗi đơn

| Cột | Kiểu | Cách dùng |
| --- | --- | --- |
| `ma`, `ma_yeu_cau` | varchar, uuid | Mã đơn do hệ thống cấp, giữ qua mọi vòng. Khóa yêu cầu giúp gửi lần đầu lặp lại vẫn chỉ tạo một đơn. |
| `employee_id`, `tai_khoan_lap_id` | int | Người nghỉ và tài khoản lập lấy từ phiên cùng hồ sơ liên kết. Tra trùng theo người, không theo tài khoản. |
| `department_id`, `phong_duyet_id`, `phong_hcns_id` | int | Đơn vị công tác, phòng cấp trên hoặc chính phòng đó, và phòng HCNS của vòng trình. Dùng để định tuyến, không nhập trên đơn. |
| `hinh_thuc`, `ly_do?` | varchar, text | Bốn giá trị tương ứng `TU_DO_KHONG_LUONG`, `PHEP_NAM`, `THAI_SAN`, `HUONG_LUONG`. Lý do lưu riêng. |
| `tu_ngay`, `den_ngay`, `buoi?` | date, date, varchar | Ngày Việt Nam. Nghỉ một ngày hoặc nửa ngày tại một mốc thì lưu hai ngày bằng nhau. Buổi để trống nếu chưa khai. Nếu có, phân biệt sáng, chiều, chiều ngày đầu hoặc sáng ngày cuối. |
| `so_nua_ngay` | int | Số ngày đề nghị nhân hai. Nhập 0,5 lưu 1, nhập 1,5 lưu 3. Không tính ngược từ số ngày lịch. |
| `luong_duyet`, `trang_thai` | varchar | Luồng `NHAN_VIEN` hoặc `TRUONG_PHONG`. Một trạng thái duy nhất cho biết bước đang chờ hoặc kết quả. |
| `lan_trinh`, `phien_ban_ghi` | int | Cùng bắt đầu ở 1. Lần trình chỉ tăng khi gửi lại. Phiên bản tăng mỗi lần đơn đổi trạng thái hoặc nội dung đã gửi. |
| `created_at`, `updated_at` | timestamptz | Thời điểm tạo và cập nhật gần nhất. |

Trạng thái đề xuất gồm `CHO_TRUONG_PHONG`, `CHO_HCNS_KIEM_TRA`, `CHO_TRUONG_PHONG_HCNS`, `CHO_PHO_TGD`, `CHO_TGD`, `CHO_NGUOI_LAP_SUA`, `HOAN_THANH`. Chỉ luồng nhân viên có `CHO_TRUONG_PHONG` và `CHO_PHO_TGD`. Chỉ luồng trưởng phòng có `CHO_TGD`. Từ chối là quyết định trong lịch sử, trạng thái hiện tại trở về `CHO_NGUOI_LAP_SUA`. Không cần thêm cột bước hiện tại hoặc bảng riêng cho từng luồng.

#### 3. `chung.luot_xu_ly_don_nghi` · một dòng cho mỗi hành động đã ghi nhận

| Cột | Kiểu | Cách dùng |
| --- | --- | --- |
| `don_nghi_phep_id`, `lan_trinh` | int | Liên kết đơn và nhóm sự kiện theo lần gửi. |
| `buoc`, `hanh_dong` | varchar | Bước thực hiện và hành động `GUI`, `XAC_NHAN`, `DUYET` hoặc `TU_CHOI`. Gửi lại là `GUI` của vòng mới. |
| `account_id`, `employee_id?`, `created_at` | int, int, timestamptz | Tài khoản, nhân sự liên kết lúc thực hiện nếu có, thời điểm. |
| `y_kien?` | text | Ý kiến theo từng lượt, tách khỏi lý do xin nghỉ. |
| `ban_gui?` | jsonb | Chỉ ở lượt gửi. Lưu nguyên nội dung bốn mục, mốc ngày, buổi, đơn vị và luồng của bản vừa gửi để xem lại khi đơn đã đổi. |
| `so_nua_ngay_xac_nhan?`, `phan_bo_thang?` | int, jsonb | Chỉ lượt HCNS xác nhận. Đơn cùng tháng dùng tổng đã kiểm. Đơn qua tháng lưu các cặp tháng `YYYY-MM` và số nửa ngày theo từng tháng. Không lưu số còn làm nguồn trừ lặp. |

Lịch sử chỉ ghi thêm. Bước `NGUOI_LAP` lưu bản gửi, các bước còn lại tương ứng năm vị trí kiểm tra hoặc duyệt ở A.1. Hai bước trưởng phòng có mã riêng, kể cả khi do một người thực hiện. Mỗi vòng chỉ có một hành động hợp lệ ở mỗi bước, bao gồm trường hợp từ chối. Đơn chỉ tạo khi gửi lần đầu, chưa đề xuất lưu nháp riêng trên máy chủ.

**Ví dụ minh họa.** Nhân viên gửi đơn 1,5 ngày, trưởng phòng từ chối. Người lập sửa còn 0,5 ngày, gửi lại và đi hết luồng. Hệ thống giữ **1 đơn, 2 lần trình và 7 dòng lịch sử**. Lần đầu có 2 dòng gửi và từ chối. Lần sau có 5 dòng gửi, trưởng phòng duyệt, HCNS kiểm tra, Trưởng phòng HCNS duyệt và Phó Tổng giám đốc duyệt. Chỉ 0,5 ngày của bản hoàn thành được ghi nhận.

**Phân bổ qua kỳ.** Ví dụ `{"2026-12":3,"2027-01":2}` tương ứng 1,5 và 1 ngày. Mỗi tháng thuộc khoảng nghỉ có một phần nguyên không âm, tổng bằng số nửa ngày HCNS xác nhận. Cho phép tháng có 0 khi không phát sinh ngày tính. Nếu chưa xác định, đánh dấu chờ đối chiếu ở kỳ liên quan, không gán cả đơn cho từng tháng hoặc báo số còn chính xác giả. Việc bắt buộc phân bổ trước khi chuyển bước chưa chốt. JSON chỉ chứa chi tiết của lượt kiểm tra, có thể tách thành bảng khi cần chấm công theo ngày.

#### 4. Toàn vẹn dữ liệu và các bảng đang dùng

- Đơn có khóa duy nhất `(id, company_id)`, `(company_id, ma)` và `(company_id, tai_khoan_lap_id, ma_yeu_cau)`. Lịch sử có khóa duy nhất `(don_nghi_phep_id, lan_trinh, buoc)`. Cấp mã bằng sequence. Đề xuất chỉ mục theo công ty, người nghỉ và ngày để đối chiếu, theo công ty, trạng thái và phòng để lấy hàng chờ. Đối chiếu đơn trùng là cảnh báo. Chưa đặt ràng buộc cấm nghỉ cùng ngày.
- Tận dụng [ô chọn ngày](../../src/components/ui/date-picker.tsx) và [cách nhập thập phân](../../src/components/contracts/ContractDraftFields.tsx). Nhận dấu phẩy hoặc chấm. Kiểm tra số ngày dương theo bước 0,5 trước khi quy đổi ở cả biểu mẫu và máy chủ. Ví dụ 0,75 báo lỗi và giữ nguyên giá trị. DB kiểm tra số nửa ngày dương, ngày đầu không sau ngày cuối và giá trị hợp lệ của hình thức, buổi, luồng, trạng thái.
- Trong một giao dịch, kiểm tra phiên và quyền hiện hành, khóa theo thứ tự công ty, quyền, đơn, kiểm tra lại phiên bản, luồng và bước. Ghi đơn, thêm lượt, ghi nhật ký và cập nhật chuông cùng giao dịch. Một quyết định đến trước có hiệu lực. Thao tác lặp hoặc từ vòng cũ không tạo lượt mới. Khi lỗi, hoàn tác toàn bộ. [Khóa hàng PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS) và [khóa ngoại, ràng buộc duy nhất](https://www.postgresql.org/docs/current/ddl-constraints.html) là cơ chế hỗ trợ. Cách lưu đơn, lịch sử và thứ tự xử lý là đề xuất của dự án theo mẫu [ĐNTT](../../src/actions/payment-request.ts).
- **Hộp việc và chuông.** Thêm nguồn đơn nghỉ cho [Hộp việc](../../src/lib/dashboard-inbox.ts) dựa trên trạng thái hiện tại. Theo [mẫu thông báo đang dùng](../../prisma/migrations/20261218083000_pc01_thong_bao_va_ai/migration.sql), đề xuất thêm `don_nghi_phep_id?` và khóa ngoại cùng công ty vào `cong_viec.thong_bao_cong_viec`, một thông báo hiện hành cho mỗi cặp đơn và tài khoản nhận. Thêm loại `DON_NGHI_PHEP` và mở rộng kiểm tra `notification_event_source_check` để mỗi tin vẫn chỉ có một nguồn đúng loại. Không dùng cột phiên bản riêng của công việc cho đơn nghỉ.
- **Quyền và nhật ký.** Dùng danh mục `phan_quyen.quyen` và quan hệ vai trò hiện tại theo B.3. Với đơn, `he_thong.nhat_ky_hoat_dong` chỉ ghi mã, bước, thao tác và thông tin truy nguyên tối thiểu. Nội dung bản gửi, lý do và ý kiến chỉ đọc trong chi tiết đơn. Sổ phép lưu lịch sử điều chỉnh theo quyền, tránh ghi thông tin riêng về lý do hưởng mức đặc thù. Không đưa số dư hoặc lý do lên chuông hay danh sách công việc.
- **Ngày công về sau.** Chưa cần bảng chấm công theo ngày, buổi nghỉ hay cấu hình luồng. Khi nối bảng công, đối chiếu từng ngày của bản hoàn thành với lịch và nguồn chấm công. Chỉ phân bổ qua kỳ theo căn cứ đã xác minh, lưu phiên bản quy tắc và lịch sử điều chỉnh.

### B.3. Quyền, trạng thái, thông báo và tệp

1. **Chọn luồng khi gửi.** Đề xuất máy chủ lấy người lập từ phiên và hồ sơ nhân sự. Trong cây hai cấp, xác định phòng công tác hoặc phòng cha của bộ phận. Đối chiếu ID người lập với người phụ trách cấp phòng, không suy từ chức danh hay quyền duyệt. Xác định Phòng HCNS theo ID nội bộ của công ty. Lưu luồng của vòng trình để giữ đúng cấp cuối sau bước HCNS, kể cả khi thay đổi cơ cấu giữa vòng. Nếu thiếu dữ liệu xác định người nhận, hiển thị bước và thông tin cần rà soát.
2. **Phạm vi và quyền.** Phạm vi cá nhân độc lập với HR toàn công ty. Hai lượt trưởng phòng dựa trên cơ cấu khi có trong luồng. Đề xuất ba quyền độc lập tại `/roles` gồm **Kiểm tra ngày nghỉ**, **Phó Tổng giám đốc duyệt đơn nhân viên** và **Tổng giám đốc duyệt đơn trưởng phòng**. Quyền thứ ba là phương án giao đúng cấp mới, chờ xác nhận. Kiểm tra công ty, chủ thể, luồng, bước và quyền hiệu lực khi mở hoặc ghi. Tuân theo [quy trình mở rộng quyền](ROLE-MANAGEMENT-CHECKLIST.md#khi-thêm-tính-năng-hoặc-quyền-mới), chưa cấp quyền hoặc chốt mã.
3. **Từ chối.** Kết thúc lượt hiện tại, chuyển về trạng thái **Chờ người lập sửa**. Lưu vòng, bước từ chối, người thực hiện, thời điểm và ý kiến nếu có. Dừng việc chờ của tất cả người nhận lượt cũ. Đơn vẫn mở và chưa phát sinh nghỉ. Chỉ chấp thuận ở cấp cuối đúng luồng mới hoàn thành đơn.
4. **Gửi lại theo đề xuất.** Giữ mã đơn và lịch sử. Tạo vòng mới theo cơ cấu khi gửi lại, tính lại người nhận đầu tiên và kiểm tra lại số ngày tại HCNS. Các quyết định cũ chỉ còn trong lịch sử, thao tác từ vòng cũ không xử lý được vòng mới. Chưa đề xuất đính kèm tệp vào đơn, ký số, gửi email hoặc thêm hạn xử lý.
5. **Truy cập sổ và Excel.** Hiện dùng chung quyền Quản lý nghỉ phép cho xem, cập nhật và xuất của công ty. Khi có đơn, đề xuất người lập xem số của mình và người xử lý xem số liên quan đến đơn được giao. Không mở quyền quản lý sổ cho người duyệt. Bảng tổng không trả lý do riêng.

| Sự kiện | Người nhận và nơi mở | Khi dừng |
| --- | --- | --- |
| Gửi, gửi lại hoặc chuyển bước | [Chuông chung](../../.agents/rules/PROFILE-DASHBOARD-RULES.md#thông-báo-theo-tài-khoản-cho-mọi-phân-hệ) mở chính đơn. **Cần tôi xử lý** hiện việc kiểm tra hoặc duyệt theo đúng luồng | Khi có quyết định, đổi lượt hoặc tài khoản hết quyền, gỡ việc chờ tương ứng |
| Từ chối ở bất kỳ lượt nào | Báo người lập, mở đúng đơn cần sửa từ **Cần tôi xử lý** hoặc chuông | Khi người lập gửi lại, gỡ việc sửa của vòng cũ |
| Hoàn thành | Người lập mở kết quả trên cùng đơn | Tin kết quả một lần, không tạo việc mới |

Áp dụng [kế hoạch thông báo](NOTIFICATION-MANAGEMENT-CHECKLIST.md). Mỗi sự kiện báo một lần mỗi tài khoản sau khi ghi thành công, kể cả khi người lập nhận lượt của chính mình. Không đưa lý do lên chuông. Kiểm tra lại quyền khi mở đường dẫn.

#### Tổng hợp chung cho sổ và Excel

1. Dùng nhân sự trong phạm vi kỳ làm gốc, kể cả người chưa nghỉ. Giữ người có số liệu kỳ trước khi đã thôi việc. Đọc sổ theo khóa người và năm. Khi cần tái hiện đơn vị lịch sử, dùng đơn vị của kỳ đã xác minh, tránh lấy phòng hiện tại thay cho lịch sử chuyển phòng. Nguồn cơ cấu theo kỳ cần chốt nếu triển khai hồi tố.
2. Khi có đơn, lấy phần phân bổ theo tháng nghỉ của đơn `HOAN_THANH` từ lượt `XAC_NHAN` của HCNS đúng vòng trình cuối. Cộng số nửa ngày theo người, năm và tháng cho hai hình thức dùng quỹ phép, chia 2. Đọc nhất quán cùng sổ. Mỗi ô tháng bằng phần nhập tay cộng phần từ đơn. Không có nguồn nào thì để trống. Mỗi đơn chỉ đóng góp một lần cho từng kỳ. Sửa tay chỉ ghi phần tay. Hệ thống tính lại tổng khi xem, không ghi tăng khi duyệt. Giữ cả ngày nhập tay khi chưa có đơn và ngày từ đơn khi chưa nhập tay.
3. Dùng [ExcelJS đã có](../../src/lib/shared/document-worker.cjs) và [Times New Roman](../../AGENTS.md#phong-chu-bieu-mau). Ghi giá trị E tại mốc báo cáo kèm trạng thái nếu là dự kiến. Tính R, S, T từ cùng các tháng đến mốc báo cáo theo [A.0](#excel-thang). Cột chưa xác định để trống và ghi chú. Dữ liệu tên và ghi chú là văn bản. Tải trực tiếp qua [Route Handler](../../.agents/rules/BACKEND-RULES.md) kiểm tra phiên, quyền và công ty. Không gửi chuông khi chỉ xem hoặc tải, không tạo liên kết công khai.
4. Dữ liệu năm 2026 là số tổng theo tháng. Không tạo đơn hồi tố từ các ô này. Khi đưa đơn vào sử dụng, đối chiếu phần giao kỳ đã ghi tay. Nếu cùng một lần nghỉ đã có trong phần tay và đơn, HCNS điều chỉnh phần tay theo lịch sử. Chỉ với số tổng tháng, hệ thống không thể tự nhận diện hai lần nghỉ có trùng nhau hay không. Sau mốc này vẫn nhập tay được cho những ngày chưa có trong đơn.

### B.4. Checklist thực hiện

- [x] Duyệt ảnh 01, tách quyền `HR_LEAVE MANAGE` và thử migration `20261230170000_phep_nam_nhan_su` trên bản sao đã phục hồi. Prisma diff khớp.
- [x] Áp dụng migration trên DB cục bộ sau khi sao lưu. Đã kiểm tra khóa, Prisma validate và diff, nạp lại web và Studio. Danh mục có quyền riêng, chưa gán vai trò. Hồ sơ vẫn có 57/71 ngày vào làm của người đang làm việc.
- [x] PN-03 · Đã áp dụng quy tắc hết phép mới tính không lương. Đạt 38 kiểm thử tính phép, lọc, điều hướng và phân quyền, TypeScript và ESLint. Bảng 2026 có 52 người tính được, 2 người vượt tổng 4 ngày, 19 người chưa đủ căn cứ. Cột cũ `khong_luong` trống ở cả 57 bản ghi. Không cần migration. Kiểm tra giao diện sáng và tối từ 320 đến 1450 px.
- [x] XL-01 · Trên bản sao PostgreSQL, kiểm tra Chrome và tệp Excel thực cho 71 người, 204,5 ngày đã dùng, 501,5 ngày còn lại ở nhóm đủ căn cứ. Thử sửa ngày vào làm, nhập vượt 0,5 ngày, xuất trước và sau mốc vượt, sửa giảm về đúng quỹ rồi dưới quỹ, lọc người thiếu ngày và thu hồi quyền. Không ghi giá trị tính vào cột cũ.
- [x] Đã thử lưu vai trò, giữ quyền khi dùng mẫu cũ, sai công ty, quyền HR riêng và hai lần ghi cùng phiên bản trên bản sao.
- [x] Đã kiểm tra trên bản sao, lần thứ hai không thêm dòng. Đã nhập trên DB cục bộ và đối chiếu lại 684 ô F–Q theo mã của 57 hồ sơ ACTIVE cùng 57 nhật ký. Quy ước riêng cho các dòng này là tháng trống trong nguồn tính 0 sau khi khớp tổng R. Tổng 204,5 ngày, 24 người có tổng 0. Năm hồ sơ cần đối chiếu tháng đầu chưa trọn. 14 hồ sơ khác chưa có dữ liệu tháng. Không sửa hồ sơ và quyền khi nhập. Bản sao lưu và công cụ đối chiếu ở `outputs/quan-ly-phep-20261230/` ngoài Git.

- [x] Đã dựng và kiểm tra [ba ảnh đề xuất](#man-hinh) trên Chrome, khung 1560 × 1020, xuất PNG 2340 × 1530. Đã kiểm tra bố cục, nhãn tiếng Việt, các nút và ví dụ 13 ngày phép, đã dùng 5, còn 8, xin 0,5, dự kiến còn 7,5. Chỉ minh họa luồng nhân viên trên máy tính, chưa kiểm thử chức năng hoặc nối dữ liệu ERP.
- [x] Dựng mẫu nhập một dòng và nhiều dòng tại `outputs/mau-nhap-nghi-theo-lan-20261230/`. Thử trên Chrome với ô T2, ba lần 1 + 0,5 + 0,5 bằng 2 ngày. Kiểm tra thêm dòng, xóa dòng và tính tổng trên mẫu cục bộ. Các ngày là ví dụ, chưa thay đổi ứng dụng hoặc DB.

- [x] Đã đối chiếu hai luồng, đúng hai cấp cuối và 7 trường hợp từ chối về người lập. Mẫu HTML ngày 29/12 đã thử hai luồng trên Chrome từ 320 đến 1366 px. Mẫu này chỉ minh họa luồng đơn. Sơ đồ hai bảng và mẫu Excel theo từng đơn ngày 29/12 đã được thay thế trong kế hoạch này.
- [x] Đã kiểm tra file nguồn, sao lưu và thử phục hồi vào PostgreSQL riêng. Chạy thử hai lần ghi lần lượt 59 và 0 hồ sơ. DB cục bộ đã ghi 59 ngày kèm 59 nhật ký HR trong một giao dịch có khóa. Đã đọc lại theo mã và ô nguồn, so khớp các cột ngoài ngày vào làm và thời điểm cập nhật. Bản sao trước nhập và biên nhận nằm trong `outputs/nhap-ngay-vao-lam-20261230/`, ngoài Git.
- [x] Rà lại 14 hồ sơ trống và kiểm tra chéo 57 ngày đã nhập. Báo cáo có địa chỉ ô nguồn tại `outputs/doi-chieu-14-ngay-vao-lam-20261230/Doi-chieu-ngay-vao-lam-14-ho-so.xlsx`, chỉ lưu cục bộ.
- [x] Đã đối chiếu các dòng Xây dựng và Petrol với danh sách ERP và tổng số ngày trong bảng 2026.
- [ ] Chốt [cách nhóm công ty thành viên](#don-vi-thanh-vien) và xác minh trường hợp trùng tên trước khi nhập. Kiểm tra số người theo từng công ty, nhập tay và ghi chú qua đổi tháng, tổng Excel, phạm vi danh bạ và chọn người khi giao việc.
- [ ] HCNS đối chiếu tên, đơn vị và ngày còn khác nhau, bổ sung ngày chưa có nguồn. Không tự thay ngày từ hồ sơ cũ.
- [x] Đã đối chiếu [quy định phép năm](#can-cu-phep), đề xuất ba bảng, hai cột hiển thị và báo cáo theo người. Kiểm tra trên ví dụ tính 13 ngày, 6 tháng, phần lẻ, tách 2,5 ngày qua năm, loại đơn chờ và tính phần vượt phép. Các tình huống liên quan đến đơn và duyệt vẫn là ví dụ thiết kế.
- [ ] NP-01, NP-03 · Làm luồng duyệt nhiều bước ở giai đoạn sau. Đối chiếu [Quy trình chung](WORKFLOW-CHECKLIST.md) với hai luồng A.1 trước khi chọn cách triển khai. Kiểm tra từ chối về người lập tại mọi bước, gửi lại và duyệt cuối trước khi nối sổ.
- [ ] PN-04 · Giữ nhập tay và cộng ngày từ đơn hoàn thành. Thử 1 ngày nhập tay + 1,5 ngày từ đơn, sửa và xóa riêng phần tay, duyệt lặp, đơn qua kỳ, nhập đầu kỳ và trường hợp một lần nghỉ có ở cả hai nguồn.
- [ ] PN-01 · Kiểm tra ngày thiếu, ngày sai, 29/02, tạo mới và sửa qua HR, AI, 3D. Thử mức 12/14/16, trước và sau mốc 5 và 10 năm, tháng dưới/bằng/trên 50%, thời gian thuộc Điều 65, nghỉ rồi quay lại, đổi công ty, kết quả lẻ và năm đã qua. Sửa căn cứ đồng thời và tạo sổ lặp vẫn giữ một bản ghi mỗi người mỗi năm.
- [ ] PN-02 · So khớp hai cột, bảng năm, xem đơn từ ô tháng, bộ lọc, phần vượt phép, số dự kiến và quyền cá nhân trên máy tính, điện thoại. Kiểm tra không lộ số dư ngoài phạm vi người xem.
- [ ] XL-01 · Khi có đơn, thử cùng người có nhiều tài khoản, đổi phòng, đơn duyệt cho tháng sau và tái xuất sau điều chỉnh. Kiểm tra tải trực tiếp khác công ty và lỗi xuất.
- [ ] XL-02 · Thử bốn hình thức, 0,5 không ghi buổi, đổi năm 1,5 + 1, phần chưa chia, chờ duyệt, trả về, gửi lại, duyệt muộn, hai đơn đồng thời. Đối chiếu R, S, T theo tháng, đảm bảo hết phép mới tính không lương.
- [ ] NP-01 · Thử hai luồng trên máy tính và điện thoại. Đối chiếu nhân viên ở phòng, ở bộ phận, trưởng bộ phận, trưởng phòng và Trưởng phòng HCNS. Thử thiếu người phụ trách và thiếu tài khoản có quyền. Kiểm tra hai cấp cuối không nhận chéo.
- [ ] NP-02 · Thử đủ bốn hình thức. Nhận 0,5 và 0.5, 1, 1,5 và 2,5. Báo lỗi cho 0, số âm và 0,75. Kiểm tra đổi số ngày hoặc hình thức, ẩn hiện ngày cuối, gửi không ghi buổi, hai nửa ngày, khoảng qua tháng, hai lịch thứ Bảy, lễ, đổi ca, cảnh báo ngày giao nhau và số dư phép năm.
- [ ] NP-03 · Thử từ chối lần lượt ở cả 4 bước của đơn nhân viên và 3 bước của đơn trưởng phòng. Mỗi lần kiểm tra đích trả, lịch sử, sửa và gửi lại đúng bước đầu. Thử kiêm nhiệm, thu hồi quyền, khác công ty, xử lý đồng thời và thao tác từ vòng cũ.
- [ ] NP-04 · Thử liên kết Hộp việc, chuông, hết trách nhiệm, tin trùng, gửi lặp và hoàn tác khi lỗi. Khi từ chối, chỉ người lập nhận việc sửa. Kiểm tra không ghi nghỉ trước khi duyệt cuối, kể cả qua nhiều lần gửi lại. Đối chiếu ví dụ 1 đơn, 2 vòng, 7 lượt tại B.2. Thử khóa ngoại khác công ty, hai người cùng xử lý, lặp yêu cầu tạo và kiểm tra lịch sử cũ sau khi sửa.
- [ ] NC-01 đến NC-05 · Sau khi chốt chính sách, kiểm tra nguồn công, lịch, phân bổ qua kỳ, điều chỉnh, không trừ trùng, khóa kỳ và giới hạn dữ liệu.
