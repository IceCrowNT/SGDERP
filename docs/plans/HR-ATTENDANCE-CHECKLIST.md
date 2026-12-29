# Kế hoạch ngày công và đơn xin nghỉ

Cập nhật **29/12/2026** · **Đã có yêu cầu về thứ tự xử lý. Phương án dưới đây chờ xác nhận, chưa triển khai.** Thuộc Nhân sự. [Quy tắc đơn nghỉ](../../.agents/rules/HR-ATTENDANCE-RULES.md) · [Kế hoạch HR](HR-CHECKLIST.md) · [A. Đặc tả yêu cầu](#a-đặc-tả-yêu-cầu) · [B. Thiết kế kỹ thuật](#b-thiết-kế-kỹ-thuật)

## A. Đặc tả yêu cầu

### A.1. Đơn xin nghỉ phép tối giản

**Yêu cầu ngày 29/12.** Một đơn đi qua ba lượt duyệt và một lượt kiểm tra theo thứ tự dưới đây. Đường chính có 5 thao tác nghiệp vụ tính cả lần gửi. ERP tự hoàn thành sau lượt cuối.

```mermaid
flowchart TD
    A([Người lập gửi đơn]) --> B[Trưởng phòng duyệt]
    B -->|Duyệt| C[Nhân viên HCNS có quyền kiểm tra ngày nghỉ]
    C -->|Xác nhận số ngày| D[Trưởng phòng HCNS duyệt]
    D -->|Duyệt| E[Phó Tổng giám đốc có quyền duyệt cuối]
    E -->|Duyệt| F([Hoàn thành và báo người lập])
```

**Đề xuất giao việc và thao tác**

| Lượt | Ai nhận | Thao tác và kết quả |
| --- | --- | --- |
| Lập | Nhân viên mở **Xin nghỉ phép** từ Truy cập nhanh trên Bàn làm việc | Tự điền họ tên và đơn vị. Chọn ngày hoặc khoảng ngày, cả ngày hoặc buổi sáng/chiều, ghi lý do rồi **Gửi đơn**. Một ngày chỉ chọn một lần. |
| 1 | Người phụ trách phòng hoặc ban của người lập | Xem thời gian nghỉ và sắp xếp công việc, bấm **Duyệt**. Nhân viên CSKH đi thẳng tới Trưởng phòng Kinh doanh. |
| 2 | Tài khoản có quyền **Kiểm tra ngày nghỉ** | Xem các ngày, buổi, đơn trùng và đối chiếu sổ phép. Bấm **Xác nhận số ngày** để chuyển tiếp. |
| 3 | Người phụ trách Phòng HCNS trong cơ cấu | Xem số ngày HCNS đã kiểm và thông tin phép còn, bấm **Duyệt**. |
| 4 | Tài khoản Phó Tổng giám đốc được cấp quyền **Duyệt cuối đơn nghỉ phép** | Bấm **Duyệt**. ERP ghi nhận thời gian nghỉ đã duyệt trên chính đơn và báo kết quả cho người lập. |

Người lập theo dõi đúng một mã đơn tại **Tôi đang theo dõi**. Người xử lý mở từ chuông hoặc Hộp việc. Trên cùng phiếu hiển thị người xin nghỉ, thời gian, lý do, số ngày, bước hiện tại và lịch sử. Chỉ hiện thao tác của lượt đang giữ. Không cần chọn người duyệt, tạo mẫu quy trình hoặc mở quyền xem toàn bộ hồ sơ nhân sự.

- **Nhiều tài khoản cùng quyền.** Đề xuất gửi đến tất cả tài khoản đủ quyền tại lượt đó. Một người xử lý hợp lệ đầu tiên là đủ. Nếu chỉ một Phó Tổng giám đốc phụ trách, quản trị viên cấp quyền cho vai trò chỉ gồm người đó.
- **Kiêm nhiệm.** Giữ [quy tắc phân quyền chung](../../.agents/rules/ROLE-MANAGEMENT-RULES.md). Người lập đủ điều kiện xử lý vẫn nhận đúng lượt. Gửi và duyệt là hai thao tác riêng. Nếu người lập ở HCNS, cùng một trưởng phòng có thể xử lý lượt 1 và 3, mỗi lượt ghi riêng.
- **Khi cần sửa.** Đề xuất cả bốn lượt có **Trả bổ sung** kèm ý kiến. Người lập sửa trên cùng mã. Nếu đổi thời gian nghỉ, đề xuất duyệt lại từ trưởng phòng và tính lại số ngày. Nếu chỉ bổ sung diễn giải, đề xuất quay lại lượt đã trả. Ba cấp duyệt có thể **Từ chối** để kết thúc. Đơn bị trả hoặc từ chối chưa ghi nhận nghỉ. Những nhánh này chờ duyệt thiết kế.

### A.2. Kiểm tra số ngày

**Bản đầu đề xuất chỉ xử lý phép năm.** ERP tách khoảng nghỉ thành từng buổi. HCNS đối chiếu lịch thực tế và sổ phép đang dùng, chỉnh các buổi được tính ngay trên đơn. Giữ nguyên khoảng thời gian người lập xin. Nếu cần sửa thời gian xin nghỉ, trả cho người lập. Lưu ai kiểm tra, số ngày được tính và thời điểm kiểm tra.

| Nội dung | Cách hiển thị đề xuất |
| --- | --- |
| Số ngày tính phép | Cộng các buổi làm việc HCNS xác nhận, ví dụ 1 buổi quy đổi 0,5 ngày. Không lấy số ngày lịch làm số phép. |
| Phép còn | HCNS có thể nhập số còn trước đơn theo sổ và xem số còn dự kiến bằng số đó trừ số ngày tính phép. Nếu chưa có số dư, hiện “Chưa đối chiếu”. |
| Trùng hoặc có nhiều đơn chờ | Đánh dấu buổi trùng của cùng người, hiển thị cả đơn chờ và đã duyệt. Cảnh báo nếu phép dự kiến âm hoặc có đơn khác vừa hoàn tất sau lần kiểm. Chưa đề xuất tự chặn hay đổi sang nghỉ không lương. |
| Sau duyệt cuối | Đơn hoàn thành là căn cứ tra cứu các buổi đã được phép nghỉ. Số dư nhập trên đơn chỉ phản ánh lúc kiểm tra. Bản đầu chưa tự ghi giảm sổ ngoài, ngày công hoặc lương. |

**Ví dụ để xác nhận lịch.** Theo [cẩm nang nội bộ, mục 6](../strategy/DOI-CHIEU-CAM-NANG-HOI-NHAP-VA-CO-CAU.md#6-các-thông-tin-vận-hành-khác), văn phòng làm đến sáng thứ Bảy, Ban QLDA/công trường làm hết thứ Bảy. Giả sử HCNS xác nhận lịch này, không có lễ, đổi ca hay đơn khác và sổ còn 5 ngày. Cùng xin nghỉ từ sáng thứ Sáu đến hết thứ Hai sẽ có kết quả dưới đây.

| Đơn vị | Thứ Sáu | Thứ Bảy | Chủ nhật | Thứ Hai | Tính phép | Dự kiến còn |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Văn phòng | 1 | 0,5 | 0 | 1 | **2,5** | **2,5** |
| Ban QLDA/công trường | 1 | 1 | 0 | 1 | **3** | **2** |

Dùng sổ hiện tại giúp thử luồng ngay khi chưa có dữ liệu đầu kỳ. Đổi lại, HCNS vẫn đối chiếu sổ và xử lý các đơn chờ đồng thời. Khi chạy thật cần thống nhất nơi ghi nhận một đơn để tránh duyệt hoặc trừ hai lần. [Cẩm nang, mục 4](../strategy/DOI-CHIEU-CAM-NANG-HOI-NHAP-VA-CO-CAU.md#4-ranh-giới-tính-năng-1office-và-sdg-erp) mô tả luồng cũ trên 1Office. Chưa quyết định chuyển hệ thống hoặc tích hợp.

### A.3. Phạm vi và căn cứ

- **Cần chốt cho bản thử.** Phạm vi chỉ phép năm hay thêm loại khác, cách xác định phòng cấp trên và HCNS, một người xử lý trong nhóm quyền, các nhánh trả lại hoặc từ chối và cách xác nhận số ngày theo sổ. Các quy tắc nghỉ hồi tố, thiếu phép, rút đơn hoặc sửa/hủy sau duyệt chưa được ấn định.
- **Giai đoạn ngày công theo yêu cầu 09/12.** Bảng tháng có một hàng mỗi người, một ô mỗi ngày. Nhân viên xem công cá nhân. HCNS đối chiếu nguồn, điều chỉnh và chốt kỳ trong phạm vi được cấp. Khi đã xác minh lịch làm việc, ngày lễ, nguồn chấm công và chính sách, dùng loại nghỉ chuẩn hóa để tính tác động tự động. Phân biệt phép đã dùng, ngày thực làm và công hưởng lương. Giữ lý do diễn giải riêng. Chưa suy công từ việc thiếu đơn, chưa mặc định 26 công hoặc tự động tính lương.
- **Tham chiếu.** [Odoo 19](https://www.odoo.com/documentation/19.0/applications/hr/time_off/request_time_off.html) minh họa cách điền sẵn người lập và chọn ngày, buổi. [Power Automate](https://learn.microsoft.com/en-us/power-automate/set-up-sequential-approvals) minh họa duyệt phép tuần tự và có [lựa chọn một người phản hồi trong nhóm](https://learn.microsoft.com/en-us/power-automate/get-started-approvals). Đây là cách làm tham khảo. Thứ tự bốn lượt do Sao Đỏ yêu cầu. Lịch và cách tính cần HCNS xác nhận.
- **AI để sau.** Nhân viên có thể nhờ trợ lý điền nháp từ ngày và buổi họ mô tả. Chat đã có, cần thêm công cụ lập đơn theo [quyền và phạm vi dữ liệu AI](../../.agents/rules/AI-ASSISTANT-RULES.md#quyền-dữ-liệu-và-vận-hành). Người lập kiểm tra và gửi. ERP tính theo quy tắc, HCNS đối chiếu. Bản thử ưu tiên chọn ngày trực tiếp, chưa cần gửi lý do riêng tư cho AI.

### A.4. Tiêu chí nghiệm thu dự kiến

| Mã | Kết quả cần xác minh khi triển khai |
| --- | --- |
| NP-01 | Lập một lần, bốn lượt đúng thứ tự, thấy bước đang chờ và kết quả trên cùng mã. Đúng cấp phòng cho nhân viên trong bộ phận. |
| NP-02 | Tách đúng ngày và buổi, xem được số ngày đã kiểm và số dư dự kiến nếu có. Nhận ra đơn chồng và dữ liệu chưa đối chiếu. |
| NP-03 | Đúng người, quyền và phạm vi của từng lượt. Xử lý lặp không chuyển hai bước. Giữ lịch sử khi trả, sửa, gửi lại và từ chối. |
| NP-04 | Hộp việc và chuông mở đúng đơn. Hết lượt thì dừng báo cần xử lý. Chỉ đơn hoàn thành ghi nhận nghỉ một lần. |
| NC-01 | Xem công theo người, tháng và ngày, phân biệt chưa xác nhận với 0 công. |
| NC-02 | Tính tác động đúng lịch, loại nghỉ, buổi, lễ, cuối tuần và đơn qua tháng. |
| NC-03 | Đơn có hiệu lực cập nhật đúng công, không trừ lặp với dữ liệu đã ghi vắng. |
| NC-04 | Xử lý đơn trùng, thay đổi, hủy và điều chỉnh kỳ đã chốt có lịch sử. |
| NC-05 | Phân quyền cá nhân, phòng và công ty. Không lộ lý do riêng tư trên lịch chung hoặc chuông. |

## B. Thiết kế kỹ thuật

### B.1. Hiện trạng và lựa chọn

Rà [schema](../../prisma/schema.prisma) và mã hiện có chưa thấy sổ phép, lịch công nhân sự hoặc đơn nghỉ chuyên biệt. Lịch tính hạn Hợp đồng có mục đích riêng. [Quy trình chung](../../src/lib/workflow-diagram.ts) có trường văn bản và tháng, hỗ trợ giao đích danh hoặc cho người phụ trách đơn vị hiện tại. Để dùng cho đơn phép cần bổ sung trường ngày nghỉ, cách giao theo nhóm quyền và cách tìm trưởng phòng khác theo cơ cấu.

Đề xuất đơn riêng trong Nhân sự, có bốn lượt cố định theo cách [Đề nghị thanh toán](../../.agents/rules/ACCOUNTING-REQUESTS-RULES.md) kết hợp cơ cấu với quyền nghiệp vụ. Dùng Hộp việc, lịch sử hoạt động và chuông chung. Tránh vận hành hai nguồn trạng thái cho một đơn. Đánh đổi là khi đổi thứ tự duyệt cần sửa logic. [Cách phân biệt phòng và bộ phận của Hợp đồng](../../src/lib/contract-approval.ts) là tiền lệ để đối chiếu, giữ [ranh giới phân hệ](MODULE-BOUNDARIES-CHECKLIST.md).

### B.2. Thiết kế DB cần giữ

**Đề xuất, chưa tạo bảng.** Một bảng đơn và một bảng lưu từng buổi giúp truy vấn trùng, ngày đã nghỉ và phân bổ qua kỳ. Dùng lại nhật ký, tài khoản, cơ cấu và thông báo. Tên chi tiết và phương án lưu lịch sử sẽ xác minh trước migration.

```mermaid
flowchart LR
    NS["nhan_su · có sẵn"] -->|Người xin| D["don_nghi_phep · đề xuất"]
    PB["phong_ban · có sẵn"] -->|Phòng lúc gửi| D
    TK["tai_khoan · có sẵn"] -->|Người lập| D
    D -->|Một dòng mỗi ngày và buổi| B["buoi_nghi_phep · đề xuất"]
    D -.->|Ghi sự kiện| LS["nhat_ky_hoat_dong · có sẵn"]
    D -->|Đề xuất bổ sung liên kết| TB["thong_bao_cong_viec · có sẵn"]
```

- Đường liền là khóa ngoại dự kiến trong cùng công ty. Nét đứt là liên kết theo sự kiện. Một đơn giữ người xin, tài khoản lập, đơn vị lúc gửi, nội dung, bước, phiên bản và kết quả kiểm phép. Mỗi buổi giữ ngày Việt Nam, buổi xin và phần HCNS xác nhận. Chỉ tính các buổi có hiệu lực trên đơn hoàn thành. Nhiều tài khoản của cùng người dùng chung căn cứ theo nhân sự.
- Kiểm tra quyền hiện hành và phiên bản trên máy chủ. Lưu thay đổi, lịch sử lượt, kết quả và chuông cùng giao dịch. Ghi tài khoản, thời điểm, vai trò, số ngày đã kiểm và quyết định từng lượt. Tránh sao chép lý do riêng tư vào nhật ký chung. Xung đột đồng thời chỉ một lần ghi hợp lệ, thao tác còn lại đọc trạng thái mới. Ghi lỗi thì hoàn tác cả giao dịch.
- Khi kết nối bảng công, đối chiếu từng ngày với lịch và nguồn chấm công, giữ căn cứ và phiên bản quy tắc. Điều chỉnh theo phần đã ghi, phân bổ đúng kỳ, không sửa âm thầm kỳ đã chốt. Chưa thiết kế sổ phép tự động hoặc bảng lương.

### B.3. Quyền, trạng thái, thông báo và tệp

1. Xác định người lập từ phiên và hồ sơ nhân sự. Phạm vi cá nhân độc lập với quyền HR toàn công ty. Với cây hai cấp, xác định phòng trực thuộc hoặc phòng cha của bộ phận ngay lúc gửi. Tới lượt tra người phụ trách phòng đó. Xác định Phòng HCNS theo ID nội bộ của công ty đã đối chiếu. Nếu thiếu đầu mối, hiện rõ lượt chưa có người nhận để sửa cơ cấu hoặc quyền. Không tự suy từ chức danh hoặc thêm lượt duyệt.
2. Hai quyền chuyên biệt cho lượt 2 và 4 cấp độc lập tại `/roles` theo [quy trình mở rộng quyền](ROLE-MANAGEMENT-CHECKLIST.md#khi-thêm-tính-năng-hoặc-quyền-mới). Không cấp tự động từ HR MANAGE. Mở và xử lý cùng kiểm tra công ty, chủ thể, bước và quyền hiện tại. Chưa đề xuất mã quyền chính thức.
3. Trạng thái chính theo A.1. Trả bổ sung lưu bước trả và lịch sử từng lần trình. Từ chối kết thúc đơn. Chỉ quyết định duyệt cuối chuyển sang hoàn thành. Chưa đề xuất yêu cầu tải tệp, ký số, gửi email hoặc thêm hạn xử lý.

| Sự kiện | Người nhận và nơi mở | Khi dừng |
| --- | --- | --- |
| Gửi hoặc chuyển bước | [Chuông chung](../../.agents/rules/PROFILE-DASHBOARD-RULES.md#thông-báo-theo-tài-khoản-cho-mọi-phân-hệ) mở chính đơn. HCNS kiểm tra trong **Cần tôi thực hiện**, ba lượt duyệt trong **Chờ tôi duyệt** | Khi có quyết định, đổi lượt hoặc tài khoản hết quyền, gỡ khỏi việc chờ tương ứng |
| Trả bổ sung | Người lập mở đơn cần sửa từ **Cần tôi thực hiện** hoặc chuông | Khi gửi lại hoặc đơn kết thúc |
| Hoàn thành hoặc từ chối | Người lập mở kết quả trên cùng đơn | Tin kết quả một lần, không tạo việc mới |

Áp dụng [kế hoạch thông báo](NOTIFICATION-MANAGEMENT-CHECKLIST.md). Mỗi sự kiện báo một lần mỗi tài khoản sau khi ghi thành công, kể cả khi người lập nhận lượt của chính mình. Không đưa lý do lên chuông. Kiểm tra lại quyền khi mở đường dẫn.

### B.4. Checklist thực hiện

- [x] Ghi nhận nhu cầu quản lý công ngày 09/12 và thứ tự xử lý đơn phép ngày 29/12. Đã đối chiếu mã, quy tắc và lịch tham khảo. Đã kiểm tra hai phép tính ở A.2, mục lục và liên kết nội bộ. Chỉ cập nhật tài liệu, chưa triển khai hay kiểm thử ứng dụng.
- [ ] Xác nhận phạm vi ở A.3 và nguồn ghi nhận khi thử nghiệm. Sau yêu cầu triển khai mới hoàn thiện thiết kế, sao lưu, thử migration và phục hồi trên DB tạm.
- [ ] NP-01 · Thử gửi trên máy tính và điện thoại, nhân viên trực thuộc phòng và bộ phận, kể cả bộ phận thiếu trưởng. Kiểm tra thiếu người phụ trách phòng hoặc thiếu tài khoản đủ quyền.
- [ ] NP-02 · Thử một buổi, nhiều ngày, qua tháng, hai lịch thứ Bảy, lễ và đổi ca. Kiểm tra số dư chưa nhập, âm, đơn trùng và đơn khác vừa hoàn thành.
- [ ] NP-03 · Thử kiêm nhiệm ở cả hai lượt, người lập đủ hoặc thiếu quyền, thu hồi quyền, truy cập khác công ty, xử lý đồng thời, trả lại và gửi lại.
- [ ] NP-04 · Thử liên kết Hộp việc, chuông, hết trách nhiệm, tin trùng, gửi lặp và hoàn tác khi lỗi. Đối chiếu số ngày trên sổ với các đơn hoàn thành.
- [ ] NC-01 đến NC-05 · Sau khi chốt chính sách, kiểm tra nguồn công, lịch, phân bổ qua kỳ, điều chỉnh, không trừ trùng, khóa kỳ và giới hạn dữ liệu.
