# Kế hoạch quản lý vai trò và phân quyền

Cập nhật ngày **30/12/2026**. Đã triển khai [giao diện quản lý danh sách vai trò lớn](#tra-vai-tro) tại `/roles`. Đã tách quyền tạo, xem toàn bộ và duyệt ĐNTT. Chờ nghiệm thu với người dùng thực tế.

Rule nghiệp vụ: [ROLE-MANAGEMENT-RULES](../../.agents/rules/ROLE-MANAGEMENT-RULES.md).

Đọc nhanh: [A. Tổng quan để duyệt](#a-tổng-quan-để-duyệt) · [Trạng thái và việc cần quyết định](#trạng-thái-và-việc-cần-quyết-định) · [Mốc thời gian](#mốc-thời-gian) · [B. Chi tiết triển khai](#b-chi-tiết-triển-khai) · [Thiết kế DB](#thiết-kế-db-cần-giữ) · [Checklist](#checklist-triển-khai-và-kiểm-chứng).

Người quản lý có thể đọc phần A trước. Phần B là nơi quản lý thiết kế, kiểm soát rủi ro và bằng chứng triển khai theo [quy chuẩn lập plan](README.md#quy-chuẩn-lập-và-cập-nhật-plan).

## A. Tổng quan để duyệt

### Mục tiêu

Thiết lập **một nơi quản lý tập trung quyền truy cập SDG ERP**, giúp trả lời rõ ba câu hỏi:

1. Tài khoản nào đang có vai trò gì?
2. Vai trò đó được xem hoặc quản lý chức năng nào?
3. Ai đã thay đổi quyền, thay đổi khi nào và có làm mất quyền quản trị hệ thống hay không?

Hệ thống sử dụng mô hình **tài khoản → vai trò → quyền**. Một tài khoản có thể kiêm nhiều vai trò; quyền hiệu lực là tập hợp quyền của các vai trò được gán. Chức vụ, phòng ban hoặc tên vai trò không tự sinh quyền truy cập.

### Phạm vi hiện tại

| Đã có trong bản đầu | Chưa thuộc phạm vi hiện tại |
| --- | --- |
| Trang `/roles` để tạo, sửa và xem vai trò | Cho quản trị viên tự đặt tên một quyền hoàn toàn mới |
| Ma trận quyền theo các chức năng đã có trong phần mềm | Tự động cấp quyền theo chức vụ hoặc người phụ trách phòng |
| Gán hoặc gỡ nhiều vai trò cho từng tài khoản | Phân quyền tổng quát theo phòng ban cho mọi phân hệ |
| Xem quyền hiệu lực trước khi lưu | Phê duyệt nhiều cấp đối với yêu cầu xin quyền |
| Chặn xóa vai trò hệ thống hoặc vai trò đang được sử dụng | Đồng bộ quyền với 1Office hoặc hệ thống bên ngoài |
| Chặn thao tác làm mất tài khoản quản trị cuối cùng | Tự cấp quyền mới cho các vai trò đang vận hành |
| Ghi nhật ký thay đổi trong cùng giao dịch dữ liệu | Nghiệm thu chính thức trên toàn bộ người dùng thực tế |

### Người dùng thao tác thế nào?

| Người dùng | Tác vụ chính |
| --- | --- |
| Quản trị phân quyền | Tạo vai trò, chọn quyền, xem số tài khoản bị ảnh hưởng, sửa hoặc xóa vai trò đủ điều kiện |
| Quản trị tài khoản | Gán vai trò có quyền không vượt quá quyền của chính mình; khóa, mở hoặc đặt lại mật khẩu theo quyền được cấp |
| Người dùng thông thường | Chỉ thấy menu, trang và thao tác phù hợp với quyền hiệu lực của tài khoản |
| Người kiểm tra | Xem nhật ký thay đổi quyền; không được sửa hoặc xóa lịch sử |

```mermaid
flowchart LR
    CATALOG["Danh mục quyền đã triển khai"] --> ROLE["Tạo hoặc sửa vai trò"]
    ROLE --> ACCOUNT["Gán vai trò cho tài khoản"]
    ACCOUNT --> EFFECTIVE["Tính quyền hiệu lực"]
    EFFECTIVE --> ACCESS["Hiện menu và kiểm tra truy cập"]
    ROLE --> AUDIT["Ghi nhật ký"]
    ACCOUNT --> AUDIT
```

Quyền mới chỉ xuất hiện trong ma trận sau khi chức năng đã có kiểm tra tại server. Vì vậy, việc nhập một tên quyền mới không thể tự bảo vệ chức năng.

### Danh mục quyền hiện hành

| Nhóm chức năng | Mức quyền hoặc hành động hiện có | Ghi chú quản lý |
| --- | --- | --- |
| Nhân sự và phòng ban | Không truy cập / Xem / Quản lý | Không tự cấp quyền vị trí hoặc tài khoản |
| Quản lý nghỉ phép | Không cấp / Quản lý | `HR_LEAVE MANAGE` độc lập với HR, cho phép xem, sửa và xuất [sổ phép](HR-ATTENDANCE-CHECKLIST.md#phep-nam) trong công ty. Không tự gán. |
| Vị trí và không gian 3D | Không truy cập / Xem / Quản lý | Tách khỏi quyền xem hồ sơ nhân sự |
| Tài sản | Không truy cập / Xem / Quản lý | Dùng quyền `ASSETS` riêng |
| Vật tư và phụ kiện | Không truy cập / Xem / Quản lý | Dùng quyền `INVENTORY` riêng; chưa tự cấp cho vai trò nào |
| Nhà cung cấp | Không cấp / Quản lý | `SUPPLIERS MANAGE` cho phép cập nhật danh mục và các tài khoản ngân hàng trong công ty. |
| Đề nghị thanh toán | Sáu ô chọn độc lập | Tạo ĐNTT, bốn cấp duyệt và Xem toàn bộ ĐNTT. Trưởng phòng xác định theo phòng trên phiếu. [Phạm vi xem](ACCOUNTING-REQUESTS-CHECKLIST.md#tiếp-nhận-đntt-đang-áp-dụng) |
| SOP kế toán | Không truy cập / Xem / Quản lý | `ACCOUNTING_SOP` áp dụng cho danh mục mẫu trong công ty. Quản trị chọn vai trò được cấp tại `/roles`. [Plan Kế toán](ACCOUNTING-REQUESTS-CHECKLIST.md) |
| Tài khoản đăng nhập | Không truy cập / Quản lý | Không được gán quyền vượt quá quyền người thao tác |
| Vai trò và phân quyền | Không truy cập / Xem / Quản lý | Quyền quản lý có thể cấp các quyền trong công ty |
| Nhật ký hoạt động | Không truy cập / Xem | Không có quyền sửa hoặc xóa lịch sử |
| Quy trình | Xem / Tạo / Duyệt / Thực hiện / Quản lý | Duyệt và thực hiện chỉ áp dụng đúng hồ sơ, bước được giao |
| Kết nối AI | Quản lý kết nối và model | Độc lập quyền sử dụng các nghiệp vụ khác |

Các quyền lịch sử `TASK`, `APPROVAL`, `SYSTEM` nằm ngoài ma trận hiện hành được giữ nguyên để không làm mất dữ liệu; chúng không chứng minh chức năng tương ứng đã được triển khai.

### Mô hình dữ liệu nhìn nhanh

Bản đầu dùng bốn bảng phân quyền đã triển khai. Hai bảng ở giữa là bảng nối nhiều–nhiều và dùng khóa ghép.

```mermaid
erDiagram
    tai_khoan ||--o{ tai_khoan_vai_tro : "được gán"
    vai_tro ||--o{ tai_khoan_vai_tro : "gồm tài khoản"
    vai_tro ||--o{ vai_tro_quyen : "được cấp"
    quyen ||--o{ vai_tro_quyen : "thuộc vai trò"

    tai_khoan {
        int id PK
    }
    vai_tro {
        int id PK
        int company_id FK
        string ma_vai_tro
    }
    quyen {
        int id PK
        string phan_he
        string hanh_dong
        string pham_vi
    }
    tai_khoan_vai_tro {
        int account_id PK,FK
        int role_id PK,FK
        boolean la_vai_tro_chinh
    }
    vai_tro_quyen {
        int role_id PK,FK
        int permission_id PK,FK
    }
```

Mỗi vai trò thuộc một công ty; hệ thống kiểm tra tài khoản và vai trò phải cùng công ty. Nhật ký hoạt động được dùng lại để ghi người thao tác và dữ liệu trước–sau, không thêm bảng nhật ký riêng cho phân quyền.

### Trạng thái và việc cần quyết định

<a id="tra-vai-tro"></a>

**Quản lý danh sách vai trò lớn · Đã triển khai phần giao diện.** Khi có nhiều vai trò chỉ cấp một hoặc hai thao tác, quản trị viên thường biết việc cần giao nhưng khó nhớ tên vai trò.

- **Danh sách vai trò** dùng bảng gọn, lọc theo 9 nhóm quyền hiện có, vai trò liên phân hệ, vai trò chưa gán hoặc vai trò hệ thống. Giữ trang cấu hình quyền riêng.
- **Gán vai trò** đặt danh sách tìm chọn bên trái, các vai trò đã chọn và quyền thay đổi bên phải. Trên điện thoại dùng một cột với nút mở phần đã chọn.
- Có thể tổ chức vai trò theo mục đích sử dụng gồm nền tảng, nghiệp vụ và bổ sung. Đây là gợi ý quản trị. Giữ mô hình một tài khoản có nhiều vai trò, chưa cần thêm quan hệ cha–con hoặc tự cấp quyền theo phòng ban.

| Tiêu chí | Thao tác cần kiểm chứng |
| --- | --- |
| VT-01 · Tìm vai trò | Lọc phân hệ, tìm không dấu theo tên, mã hoặc quyền. Chọn một quyền cụ thể thì chỉ hiện vai trò cấp quyền đó, ưu tiên ít quyền kèm theo. Vai trò có nhiều phân hệ xuất hiện ở từng bộ lọc phù hợp và chỉ tính một lần trong tổng. |
| VT-02 · Gán vai trò | Chọn đúng tài khoản bằng họ tên và tên đăng nhập. Đổi bộ lọc vẫn giữ lựa chọn. Trước khi lưu thấy quyền tăng, mất và quyền vẫn do vai trò khác cấp. Phân biệt quyền trong ma trận với điều kiện xử lý từng hồ sơ. |
| VT-03 · Giảm trùng lặp | Khi tạo vai trò, nếu bộ quyền đã chọn trùng với vai trò có sẵn trong ma trận và vai trò đó không có quyền ngoài ma trận, hiển thị tên và mã để cân nhắc dùng lại. Không tự gộp, chặn tạo hoặc gán quyền. |

Tham khảo [SAP IAM Information System](https://help.sap.com/docs/SAP_S4HANA_CLOUD/53e36b5493804bcdb3f6f14de8b487dd/82d17cfdb0f3464b9735e4ded705f71f.html) về tra cứu quan hệ giữa quyền truy cập, vai trò và người dùng, [Azure RBAC](https://learn.microsoft.com/en-us/azure/role-based-access-control/role-assignments-portal) về lọc vai trò khi gán và [IBM Carbon](https://carbondesignsystem.com/components/data-table/usage/) về bảng có tìm kiếm và lọc. Thứ tự ưu tiên theo quyền đi kèm là đề xuất cho Sao Đỏ.

Ưu tiên tra trực tiếp trong ma trận. [Trợ lý AI](AI-ASSISTANT-CHECKLIST.md) đã tìm được vai trò theo tên hoặc mã. Sau này có thể thêm tra cứu quyền theo cách diễn đạt của quản trị viên, trả về lựa chọn và quyền đi kèm để đối chiếu. Chưa đưa vào bản đầu.

**Trang cấu hình vai trò.** Danh sách tóm tắt theo phân hệ. Tạo, sửa và xem trên trang riêng trong `/roles`. [Mẫu trang chỉnh sửa của SAP Fiori](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page)

| Nội dung | Trạng thái | Ý nghĩa |
| --- | --- | --- |
| Mô hình tài khoản → vai trò → quyền | Đã triển khai | Quyền lấy từ DB, không suy từ tên `ADMIN` hoặc chức vụ |
| Giao diện `/roles` và gán vai trò | Đã triển khai | Có ma trận, xem ảnh hưởng và bảo vệ khi xóa |
| Kiểm soát vượt quyền, khác công ty và quản trị cuối cùng | Đã triển khai, đã kiểm chứng kỹ thuật trước đây | Cần tiếp tục giữ trong mọi thay đổi sau này |
| Quyền Workflow, Vị trí, Tài sản, AI và Vật tư | Đã đưa vào ma trận | Không tự động cấp quyền vận hành |
| Phân quyền tổng quát theo phòng ban | Chờ nhu cầu nghiệp vụ cụ thể | Chưa mở tùy chọn phạm vi phòng trên giao diện |
| Chú thích quyền xem bản đồ 3D | Đã tách | Mở bản đồ bằng quyền vị trí, xem người và thiết bị theo quyền tương ứng |
| Dùng thử với nhóm tài khoản thực tế | Chưa thực hiện | Là điều kiện trước khi nghiệm thu vận hành |

Không có đề xuất thay schema hoặc thay chính sách quyền trong lần chuẩn hóa tài liệu này.

### Mốc thời gian

#### Các mốc đã hoàn thành

| Thời gian | Mốc công việc | Kết quả |
| --- | --- | --- |
| **04/11/2026** | Hoàn thiện nền quản lý vai trò | Bổ sung migration phân quyền, ràng buộc cùng công ty, vai trò chính và chuyển đặc quyền cũ thành quyền DB tường minh |
| **05–06/11/2026** | Hoàn thiện kiểm soát quyền và Workflow | Bảo vệ quản trị cuối cùng, chống vượt quyền; đưa quyền Workflow vào quản lý tập trung và kiểm tra cấp/thu hồi |
| **09/11/2026** | Hoàn thiện giao diện quản lý | Đồng bộ giao diện vai trò, tài khoản, nhật ký trên desktop/mobile; nhóm phân quyền 9/9 E2E và nhóm nhân sự/tài khoản 14/14 đạt |
| **12/11/2026** | Mở rộng quyền Tài sản và trải nghiệm chọn dữ liệu | Đưa `ASSETS` vào ma trận; ô tìm/chọn nhân sự hỗ trợ không dấu và lưu đúng ID |
| **16/11/2026** | Mở rộng quyền quản trị AI | Quyền `AI MANAGE_CONNECTIONS` quản lý kết nối và model độc lập với các quyền nghiệp vụ |
| **01/12/2026** | Mở rộng quyền Vật tư và chuẩn hóa tài liệu | Đưa `INVENTORY` vào ma trận, không tự cấp grant; chuẩn hóa plan theo bố cục để duyệt và triển khai |

#### Lịch dự kiến để nghiệm thu vận hành

| Thời gian dự kiến | Công việc | Người phối hợp / đầu ra |
| --- | --- | --- |
| **18/11/2026** | Sửa nhãn mô tả HR còn gộp “bản đồ 3D”; chuẩn bị mẫu rà soát tài khoản–vai trò–quyền | Lập trình viên; không thay quyền hoặc DB |
| **19–20/11/2026** | Rà tài khoản và quyền cần dùng của nhóm pilot | Người phụ trách các bộ phận xác nhận danh sách |
| **23–25/11/2026** | Pilot cấp, thu hồi và kiểm tra truy cập thực tế | Quản trị phân quyền và người dùng pilot; có biên bản lỗi/kết quả |
| **26/11/2026** | Khắc phục điểm phát hiện và kiểm tra lại | Lập trình viên; chỉ đóng các lỗi thuộc phạm vi bản đầu |
| **27/11/2026** | Rà nhật ký, bảo vệ quản trị cuối cùng và quyền hiệu lực; họp đánh giá | Người phụ trách xác nhận đạt hoặc nêu phần cần bổ sung |
| **30/11/2026** | Mốc dự phòng và chốt biên bản nghiệm thu | Hoàn thành nếu không còn lỗi nghiêm trọng; phần mở rộng chuyển sang kế hoạch sau |

Các ngày từ 18–30/11 là **kế hoạch dự kiến**, phụ thuộc lịch của người phụ trách và việc cung cấp tài khoản pilot. Thay đổi lịch không đồng nghĩa thay đổi phạm vi hoặc tự duyệt triển khai thêm chức năng.

### Điều kiện nghiệm thu

| Hạng mục | Hiện tại | Điều kiện hoàn thành |
| --- | --- | --- |
| Thiết kế và DB phân quyền | Hoàn thành | Bốn bảng và ràng buộc cùng công ty hoạt động |
| Giao diện quản lý | Hoàn thành | Tạo/sửa/xóa hợp lệ, gán/gỡ và xem quyền hiệu lực |
| Kiểm thử kỹ thuật | Đã có kết quả trước đây | Cấp/thu hồi, truy cập trực tiếp, đồng thời, audit và bảo vệ quản trị cuối cùng đạt |
| Rà soát người dùng thực tế | Dự kiến **19–20/11/2026** | Xác nhận đúng tài khoản, vai trò và quyền cần dùng |
| Pilot vận hành | Dự kiến **23–25/11/2026** | Người có quyền và không có quyền hoàn thành các ca kiểm tra thực tế |
| Nghiệm thu vận hành | Mục tiêu **27–30/11/2026** | Người phụ trách xác nhận kết quả và ký biên bản |

Chỉ nghiệm thu khi người có quyền và người không có quyền đều được thử trên các thao tác thực tế; thu hồi quyền phải có hiệu lực từ request tiếp theo; không mất tài khoản quản trị cuối cùng; mọi thay đổi quan trọng có nhật ký tra cứu được.

---

## B. Chi tiết triển khai

- [x] Đã thử cấp, thu hồi và tải lại hai quyền trong nhóm Kế toán trên Chrome với DB thử nghiệm. DEFAULT được cấp quyền tạo một lần, không tự cấp lại sau khi gỡ. Chưa cấp quyền xem toàn bộ. Giữ bốn quyền duyệt. Quyền tiếp nhận cũ được bảo toàn ngoài ma trận cấp mới. [Phạm vi tiếp nhận và chứng từ](ACCOUNTING-REQUESTS-CHECKLIST.md#tiếp-nhận-đntt-đang-áp-dụng)


### Phạm vi sở hữu và nguồn chính

- [Rule phân quyền](../../.agents/rules/ROLE-MANAGEMENT-RULES.md) quản lý hành vi nghiệp vụ hiện hành.
- Plan này quản lý phạm vi, quyết định DB, tiến độ, kiểm chứng và việc còn lại.
- Quyền riêng của từng phân hệ được thiết kế và kiểm chứng tại plan sở hữu; plan này chỉ xác nhận quyền đã được đưa vào ma trận.
- Chuẩn kỹ thuật chung tra tại [Database](../../.agents/rules/DATABASE-RULES.md), [Backend](../../.agents/rules/BACKEND-RULES.md) và [Frontend](../../.agents/rules/FRONTEND-RULES.md), không chép lại tại đây.

### Bộ vai trò tối thiểu

| Vai trò khởi tạo | Loại | Mục đích |
| --- | --- | --- |
| `ADMIN` | Vai trò hệ thống | Quản trị các chức năng đã được cấp trong bản cài mới |
| `DEFAULT` | Vai trò hệ thống | Vai trò duy nhất tự gán khi bỏ trống lựa chọn. Khởi tạo với quyền Tạo ĐNTT, quản trị được chỉnh quyền |
| `HR_MANAGER` | Vai trò tùy chỉnh | Quản lý hành chính nhân sự; không phải chức vụ hoặc người duyệt mặc định |

- Vận hành được tạo thêm vai trò tùy chỉnh theo nhu cầu; không sinh sẵn vai trò cho mọi chức danh hoặc phòng ban.
- Seed cài mới chỉ tạo ba vai trò trên. Seed không được dùng để phục hồi vai trò đã xóa hoặc quyền đã bị thu hồi trên DB đang vận hành.
- Các vai trò mẫu cũ `IT_ADMIN`, `HR_STAFF`, `DEPT_HEAD`, `ACCOUNTANT`, `STAFF` đã được loại khỏi bộ khởi tạo sau khi kiểm tra gán và quyền.
- Quyền mới không tự cấp cho `ADMIN`, `HR_MANAGER` hoặc vai trò đang dùng. Người quản lý phải chọn quyền phù hợp tại `/roles`.

### Ma trận và kiểm soát nghiệp vụ

| Trường hợp | Kiểm soát bắt buộc |
| --- | --- |
| Nhiều vai trò | Hợp nhất quyền của cùng một tài khoản; không cộng quyền giữa các tài khoản của cùng nhân sự |
| `MANAGE` và `VIEW` | `MANAGE` bao gồm `VIEW` với nhóm hai mức; Workflow giữ các hành động độc lập |
| Gán vai trò | Người chỉ quản lý tài khoản không được gán quyền vượt quyền của mình |
| Sửa hoặc xóa vai trò | Mã vai trò bất biến; chặn xóa vai trò hệ thống hoặc đang dùng |
| Quản trị cuối cùng | Luôn còn ít nhất một tài khoản sử dụng được có cả `ACCOUNTS MANAGE` và `ROLES MANAGE` |
| Nghỉ việc hoặc khóa tài khoản | Thu hồi phiên; gán vai trò không tự mở lại tài khoản |
| Grant ngoài ma trận | Giữ nguyên khi lưu; không tự đổi quyền lịch sử thành quyền mới |
| Thay đổi quyền | Ghi audit trong cùng transaction; quyền hiệu lực được đọc lại từ DB ở request tiếp theo |

Chi tiết hành vi là nguồn chính tại [ROLE-MANAGEMENT-RULES](../../.agents/rules/ROLE-MANAGEMENT-RULES.md).

### Khi thêm tính năng hoặc quyền mới

Quản trị viên chỉ chọn được **quyền của chức năng đã triển khai**. Quy trình thêm quyền mới:

1. Lập trình viên xác định hành động, phạm vi và kiểm tra quyền ở menu, trang, truy vấn và Server Action; mặc định từ chối khi chưa được cấp.
2. Thêm quyền vào bảng `quyen` bằng migration cho DB hiện có và đồng bộ seed cho cài mới. Không chạy lại seed để sửa quyền vận hành.
3. Cập nhật `src/lib/role-catalog.ts`, validation và giao diện nếu có hành động khác `VIEW`/`MANAGE`.
4. Kiểm thử cấp, thu hồi, truy cập URL/action trực tiếp, phạm vi dữ liệu và ảnh hưởng tới vai trò hiện có.
5. Sau triển khai, người quản lý chọn quyền mới cho vai trò phù hợp tại `/roles`; hệ thống không tự cấp hàng loạt.

Các quyền đã tích hợp gần đây được quản lý chi tiết tại [Vị trí](LOCATION-MANAGEMENT-CHECKLIST.md), [Tài sản](ASSET-MANAGEMENT-CHECKLIST.md), [Vật tư](INVENTORY-MANAGEMENT-CHECKLIST.md), [Workflow](WORKFLOW-CHECKLIST.md) và [Cài đặt AI](SYSTEM-SETTINGS-CHECKLIST.md).

### Thiết kế DB cần giữ

| Bảng | Khóa chính | Vai trò |
| --- | --- | --- |
| `vai_tro` | `id` | Vai trò trong từng công ty; mã vai trò duy nhất trong công ty |
| `quyen` | `id` | Danh mục phân hệ, hành động và phạm vi |
| `tai_khoan_vai_tro` | `account_id` + `role_id` | Gán nhiều vai trò cho tài khoản; đánh dấu vai trò chính |
| `vai_tro_quyen` | `role_id` + `permission_id` | Ma trận quyền của vai trò |

- Giữ hai bảng nối bằng khóa ghép; không thêm ID riêng chỉ để thay đổi hình thức.
- Role gắn với tài khoản, không gắn trực tiếp với chức vụ. Nhật ký tham chiếu tài khoản thao tác.
- Trigger `tai_khoan_vai_tro_cung_cong_ty` chặn gán tài khoản và vai trò khác công ty.
- Partial unique `tai_khoan_mot_vai_tro_chinh` bảo đảm mỗi tài khoản có tối đa một vai trò chính; các vai trò khác vẫn được hợp nhất quyền.
- Mutation khóa theo thứ tự công ty → advisory `(260126, companyId)`, đọc lại quyền, phiên và `updated_at`, sau đó thay đổi dữ liệu và ghi audit trong cùng transaction.
- Migration `20261104110000_quan_ly_vai_tro` chuyển đặc quyền cũ thành grant tường minh; runtime không dùng tên `ADMIN` để suy quyền.
- Không sửa `pham_vi` của quyền toàn cục để giả lập quyền theo phòng. Khi một phân hệ thực sự cần phạm vi phòng, phải thiết kế cách cấp quyền và bộ lọc server tại plan của phân hệ đó.
- Luồng tự cấp DEFAULT và kiểm tra quyền của người cấp được quản lý tại [plan cá nhân](PROFILE-DASHBOARD-CHECKLIST.md#thiết-kế-db-cần-giữ).

### Đồng thời, audit và bảo toàn dữ liệu

- Giao diện gửi `updated_at`; server từ chối ghi đè khi bản ghi đã thay đổi và yêu cầu tải lại dữ liệu mới.
- Kiểm tra quyền, ràng buộc quản trị cuối cùng, thay đổi role/grant và ghi `nhat_ky_hoat_dong` phải nằm trong cùng transaction.
- Thay đổi grant không cần buộc đăng xuất; request tiếp theo đọc lại quyền từ DB. Thay đổi mật khẩu, người sở hữu hoặc trạng thái tài khoản tăng phiên bản đăng nhập để thu hồi phiên. Sửa tên hiển thị hoặc gán lại vai trò giữ phiên hiện hành.
- Không reset DB, chạy lại seed hoặc xóa grant để “đồng bộ” ma trận. Migration chỉ bổ sung catalog và ràng buộc; cấp quyền vận hành là thao tác riêng có audit.
- Backup RBAC trước lần dọn vai trò đã lưu cục bộ tại `outputs/role-cleanup/`; lịch sử lâu dài nằm trong Git và migration.

### Giao diện và khả năng sử dụng

**Kiểm chứng [quản lý danh sách vai trò lớn](#tra-vai-tro)**

- [x] VT-01. [Danh sách](../../src/components/roles/RoleBrowser.tsx) dùng lại [nhóm quyền](../../src/components/roles/permission-groups.ts). Lọc và phân trang 12 vai trò mỗi trang ở trình duyệt. Hiển thị quyền rộng hơn khi tìm quyền Xem, tính cả quyền ngoài ma trận trong số quyền đi kèm.
- [x] VT-02. [Gán vai trò](../../src/components/roles/RoleAssignment.tsx) giữ nháp riêng từng tài khoản khi đổi bộ lọc, tài khoản hoặc tab trong trang. So sánh quyền trước và sau, chỉ ra nguồn còn cấp, nhắc quyền cần có kèm theo. Dùng lại thao tác lưu, quyền và nhật ký hiện hành. Không có sự kiện cần gửi thông báo mới.
- [x] VT-03. [Trang tạo](../../src/components/roles/RoleEditor.tsx) so sánh từng mức và thao tác với dữ liệu có sẵn. Chỉ gợi ý khi đã chọn quyền. Không kết luận tương đương về phạm vi hồ sơ.
- [x] [Kiểm thử tra cứu và gán](../../tests/unit/role-browser.test.ts), TypeScript, ESLint. Thử component thật trên Chrome với 250 vai trò giả lập, giao diện sáng và tối, 320–1380 px. Kiểm tra tìm không dấu, phân trang, lọc quyền, giữ nháp, khôi phục, chỉ xem và cảnh báo trùng. Mô phỏng phản hồi lưu, không ghi vào hệ thống đang chạy.
- [ ] Chạy lại kiểm thử tích hợp với PostgreSQL thử nghiệm cho trang mới và nghiệm thu thực tế.
- [ ] Nếu mở rộng phạm vi máy chủ, đối chiếu cờ vai trò chính. [getRoles](../../src/actions/role.ts) trả danh sách ID không kèm cờ chính, thao tác lưu chọn ID đầu. Giao diện giữ thứ tự các ID đã nhận còn được chọn và nối vai trò mới vào cuối.
- [ ] Đo thời gian và lượng dữ liệu của `getRoles()` trước khi quyết định tách truy vấn và phân trang phía máy chủ. Hiện máy chủ trả cả hai danh sách.

**Giao diện đang chạy**

- Danh sách vai trò hiển thị quyền, phân hệ và số tài khoản. Người quản lý sửa được ma trận quyền DEFAULT tại trang cấu hình.
- Xóa vai trò tùy chỉnh hiển thị các tài khoản đang sử dụng và có lối sang đổi vai trò; chỉ cho xác nhận khi đã hết gán.
- Ô chọn nhân sự khi tạo hoặc sửa tài khoản hỗ trợ tìm không dấu, lưu đúng ID và không nhận chữ nhập tự do.
- Desktop và mobile không được tràn ngang; thông tin kỹ thuật như ID, version và metadata không cần thiết không hiển thị cho người dùng.
- Trang cấu hình vai trò giải thích từng quyền. Tab Gán vai trò hiển thị danh tính, trạng thái và vai trò hiện có. Trong form, thay đổi được tóm tắt theo vai trò thêm/gỡ. Mở Xem quyền tổng hợp để tra quyền từ các vai trò đang chọn.

### Checklist triển khai và kiểm chứng

#### Đã hoàn thành

<a id="quan-ly-hop-dong"></a>

- [x] **Quản lý hợp đồng.** Đã tạo riêng vai trò HD_QUAN_LY trên DB cục bộ của công ty Sao Đỏ, chỉ cấp CONTRACT.MANAGE, chưa gán tài khoản. [Quyền theo hồ sơ](../../.agents/rules/CONTRACT-MANAGEMENT-RULES.md#quyền-đọc-hợp-đồng) dùng chung với sổ và chi tiết. Đạt 5 ca quản lý vai trò và 8 ca phạm vi trên PostgreSQL thử có dữ liệu nền HR.VIEW. Đã cập nhật mô tả hai quyền lập và quản lý theo [trạng thái nút dừng hồ sơ](CONTRACT-MANAGEMENT-CHECKLIST.md#dung-ho-so). Giữ nguyên phân quyền.
- [x] Nhóm Hợp đồng tại `/roles` có 12 quyền độc lập, gồm [Quản lý hợp đồng](CONTRACT-MANAGEMENT-CHECKLIST.md#quyền-đọc-từng-hợp-đồng) và hai ô duyệt nội bộ theo [HĐ-17](CONTRACT-MANAGEMENT-CHECKLIST.md#tham-dinh-khdt). Phần mô tả nêu rõ hai quyền này dùng khi KHĐT chọn [Qua Ban QLDA](CONTRACT-MANAGEMENT-CHECKLIST.md#chon-luong-khdt). [Migration](../../prisma/migrations/20261219090000_pc01_khdt/migration.sql) chỉ thêm vào danh mục quyền, quản trị viên tự chọn vai trò nhận từng quyền. Đã kiểm tra [ma trận](../../tests/unit/role-permissions.test.ts), 5/5 [ca phân quyền trên DB riêng](../../tests/integration/contracts-roles.test.cjs) và [lượt duyệt KHĐT](../../tests/integration/contracts-khdt.cjs), gồm thu hồi trên phiên đang mở và giữ quyền khi lưu biểu mẫu cũ. Quyền [Cài đặt hạn xử lý hợp đồng](SYSTEM-SETTINGS-CHECKLIST.md#han-va-nhac-viec) độc lập với quyền xử lý. Chỉ thêm vào danh mục, không tự gán.

- [x] Từ thẻ AI có thể rà trước trạng thái đăng nhập, danh sách vai trò của một tài khoản hoặc một mức quyền của vai trò. Công việc, Quy trình, Kế hoạch năm và AI hỗ trợ cấp/gỡ từng quyền thao tác. Kiểm tra quyền hiện hành, phiên bản, quản trị viên cuối và ghi audit trong nghiệp vụ hiện có. Chrome trên DB thử đã xác nhận khóa tài khoản từ dashboard và hiển thị cùng biên nhận trước và sau khi tải lại.

- [x] Trang tạo/sửa/xem quyền có điều hướng theo phân hệ, bộ chọn trên điện thoại và tìm kiếm không dấu trên mọi nhóm. Khi chuyển nhóm, form giữ thay đổi. Thanh lưu cho soát mức trước/sau và số tài khoản có vai trò. Bốn ca Chrome đạt: tạo và chỉ xem (1366×768, 390×844), sửa liên phân hệ và đối chiếu grant đã lưu, xem gán vai trò, gỡ gán trước khi xóa.

- [x] Áp dụng [quy ước duyệt hồ sơ do mình lập](../../.agents/rules/ROLE-MANAGEMENT-RULES.md) cho ĐNTT, Kế hoạch năm, Quy trình và nghiệm thu phiếu giao việc. Đã kiểm thử phòng một người đi đủ sáu bước ĐNTT, tự duyệt kế hoạch năm và nghiệm thu việc được giao lại. Migration đã thử trên bản phục hồi trước khi áp dụng vào DB cục bộ.
- [x] Trang Vai trò có bốn quyền duyệt ĐNTT độc lập cho Kế toán, Kế toán trưởng, Giám Đốc Tài Chính và Tổng Giám Đốc. Quản trị viên gán tài khoản theo [plan ĐNTT](ACCOUNTING-REQUESTS-CHECKLIST.md).

- [x] Hiển thị chú thích từng quyền trong trang cấu hình vai trò. Rút gọn tab Gán vai trò và form chọn vai trò, hiển thị thay đổi trước khi lưu và cho mở quyền tổng hợp theo nhu cầu. Hai ca Chrome đạt cho chế độ chỉ xem và cho luồng đổi vai trò, kiểm tra quyền trùng rồi xóa vai trò đã hết người dùng.

- [x] Triển khai bốn bảng RBAC, khóa ghép, ràng buộc cùng công ty và tối đa một vai trò chính.
- [x] Triển khai `/roles`: tạo/sửa vai trò, ma trận, số tài khoản chịu ảnh hưởng, gán/gỡ và xóa có bảo vệ.
- [x] Đã gỡ 40 liên kết và xóa vai trò trống `BASIC_1` trên DB local `sdg_erp`. Giữ 54 liên kết còn lại, chuyển 36 cờ vai trò chính sang `DEFAULT` đã gắn sẵn. Đã đối chiếu sau giao dịch, quyền và trạng thái đăng nhập của 40 tài khoản giữ nguyên. Có 41 mục nhật ký và [bản sao lưu cục bộ](../../outputs/role-cleanup/basic-1-20261229/backup.json).
- [x] Bỏ đặc quyền ngầm theo mã `ADMIN`/`IT_ADMIN`; quyền hiệu lực lấy từ DB.
- [x] Tách quyền HR, ACCOUNTS, ROLES và AUDIT; menu, trang và action dùng cùng chính sách.
- [x] Thêm các hành động Workflow; giới hạn người gửi, người được giao và người điều phối theo nghiệp vụ Workflow.
- [x] Đã thêm LOCATIONS, ASSETS, AI `MANAGE_CONNECTIONS`, INVENTORY và `ACCOUNTING_SOP` vào danh mục, kiểm tra dữ liệu và ma trận. Với SOP, đã kiểm tra các mức Xem/Quản lý và biểu mẫu vai trò cũ, đồng thời xác minh migration đăng ký hai quyền trên DB phục hồi và giữ nguyên các quyền đã gán.
- [x] Chặn sửa vượt quyền, gán khác công ty, mất quản trị cuối cùng và ghi đè phiên bản cũ; mutation và audit cùng transaction.
- [x] Mở chỉnh quyền DEFAULT qua giao diện, Server Action và PostgreSQL. Giữ mã hệ thống, chặn xóa và ghi lịch sử sửa quyền. Đã kiểm thử trên Chrome việc sửa vai trò, cấp tài khoản có tên trùng và đăng nhập lần đầu. Kiểm thử tích hợp xác nhận quyền của người cấp được kiểm tra cả khi bỏ trống vai trò.
- [x] Thu gọn bộ khởi tạo còn `ADMIN`, `DEFAULT`, `HR_MANAGER`; seed không phục hồi vai trò hoặc grant đã bị xóa.
- [x] Kiểm thử phân quyền trước đây đã bao phủ cấp/thu hồi, truy cập trực tiếp, vòng đời tài khoản, Workflow, đồng thời, rollback audit và bảo vệ quản trị cuối cùng.
- [x] Giao diện vai trò, tài khoản và nhật ký đã được kiểm tra trên desktop/mobile; nhóm phân quyền 9/9 E2E và nhóm nhân sự/tài khoản 14/14 đạt tại lần kiểm tra 09/11.
- [x] Chuẩn hóa plan ngày 17/11 theo bố cục A/B, bổ sung luồng, ERD và phần đọc nhanh; không đổi mã nguồn, DB, quyền hoặc ba rule kỹ thuật chung.

#### Còn lại

- [ ] **19–20/11/2026:** Rà danh sách tài khoản, vai trò và quyền cần dùng với người phụ trách từng bộ phận.
- [ ] **23–25/11/2026:** Dùng thử cấp và thu hồi quyền trên nhóm tài khoản pilot, gồm cả trường hợp không có quyền và truy cập URL trực tiếp.
- [ ] **26/11/2026:** Khắc phục điểm phát hiện trong phạm vi bản đầu và kiểm tra lại các ca bị ảnh hưởng.
- [ ] **27–30/11/2026:** Xác nhận nhật ký, bảo vệ quản trị cuối cùng và quyền hiệu lực sau thay đổi; người phụ trách nghiệm thu vận hành.
- [ ] Chỉ thiết kế phạm vi phòng ban tổng quát khi có phân hệ nêu rõ dữ liệu, người dùng và hành động cần giới hạn.

### Tiêu chí nghiệm thu vận hành

| Nhóm kiểm tra | Kết quả cần đạt |
| --- | --- |
| Đúng quyền | Tài khoản chỉ thấy và thực hiện đúng chức năng được cấp; truy cập trực tiếp vẫn bị chặn khi thiếu quyền |
| Cấp và thu hồi | Quyền thay đổi từ request tiếp theo; không cần sửa code theo từng lần gán |
| Bảo toàn quản trị | Không thao tác nào làm mất tài khoản quản trị cuối cùng |
| Cùng công ty | Không gán vai trò hoặc đọc dữ liệu phân quyền chéo công ty |
| Đồng thời | Hai người sửa cùng vai trò không âm thầm ghi đè dữ liệu mới hơn |
| Nhật ký | Tra được ai thay đổi vai trò/quyền, thời điểm và dữ liệu trước–sau |
| Khả năng sử dụng | Người phụ trách hiểu ma trận, tự gán đúng quyền và hoàn thành pilot không cần can thiệp DB |

### Tài liệu liên quan

[Tổng quan kế hoạch](README.md) · [HR](HR-CHECKLIST.md) · [Tài khoản và không gian cá nhân](PROFILE-DASHBOARD-CHECKLIST.md) · [Workflow](WORKFLOW-CHECKLIST.md) · [Vị trí](LOCATION-MANAGEMENT-CHECKLIST.md) · [Tài sản](ASSET-MANAGEMENT-CHECKLIST.md) · [Vật tư](INVENTORY-MANAGEMENT-CHECKLIST.md) · [Cài đặt AI](SYSTEM-SETTINGS-CHECKLIST.md)

### Quản trị sử dụng AI — 17/11/2026

Catalog/ma trận/guard bổ sung AI MANAGE_LIMITS và VIEW_USAGE; kết nối vẫn MANAGE_CONNECTIONS. Menu cài đặt hiện theo hợp ba quyền, mỗi action kiểm tra lại quyền/công ty. Migration chỉ thêm catalog, không tự cấp grant. AI USE mở rộng nhiều tài khoản chưa triển khai, quyền pilot giữ nguyên. Thiết kế và kiểm chứng tại [plan AI](AI-ASSISTANT-CHECKLIST.md#quản-trị-api-openai-mở-rộng--17112026).


### Quyền Kế hoạch năm

- [x] Ma trận và tóm tắt quyền có nhóm Kế hoạch năm. Quyền lập, cập nhật, xem toàn công ty và duyệt sử dụng cùng quyền nền VIEW. Form cũ giữ các grant kế hoạch, không tự cấp khi migration. [Phạm vi và kiểm chứng](ANNUAL-PLANNING-CHECKLIST.md#b3-quyền-và-phạm-vi)

### Quyền Công việc — 20/11/2026

- [x] Danh mục `SUPPORT_TASK`: VIEW, CREATE, EXECUTE, ACCEPT, MANAGE; form role và tổng quyền tài khoản hiển thị riêng. Mọi thao tác cần VIEW; MANAGE không thay EXECUTE/ACCEPT.
- [x] Session/query đọc grant hiện hành, server lọc phạm vi công việc; form cũ thiếu trường mới giữ nguyên grant công việc. Chi tiết phạm vi do [plan Công việc](TASK-MANAGEMENT-CHECKLIST.md#b2-cách-tính-quyền-và-người-nhận-thông-báo) sở hữu.
- [x] E2E tạo role với VIEW/EXECUTE và đối chiếu đúng grant trên DB thử đạt; quyền thực tế không thay đổi.
- [ ] Chọn/gán quyền tài khoản pilot; migration không tự cấp DEFAULT/admin hoặc chuyển TASK cũ.

- [x] Thử Công việc trên local 20/11 theo yêu cầu: hai phòng/năm nhân sự-tài khoản/bốn role có nhãn TEST, tạo/gán qua action có audit; tài khoản thử đã khóa sau kiểm chứng. Dữ liệu thật của `namdh` giữ nguyên. Phạm vi và kết quả tại [plan Công việc B.8](TASK-MANAGEMENT-CHECKLIST.md#b8-thử-luồng-trên-web-local-bằng-tài-khoản-riêng--20112026).

### Quyền cộng tác tài liệu phòng

- [x] Ma trận có quyền **Cộng tác tài liệu phòng · Chỉnh sửa**, dùng cùng quyền Xem tài liệu. Không tự cấp quyền cho vai trò có sẵn. [Phạm vi thư viện](DOCUMENT-MANAGEMENT-CHECKLIST.md#a3-phòng-ban-cá-nhân-và-thư-mục).
