# Kế hoạch tổng thể Công việc và Quy trình

**27/11/2026 · Đề xuất để đánh giá · Chưa triển khai liên kết.** Công việc đã có bản thử ticket, đang chờ nghiệm thu vận hành. Quy trình ở **0%**, chờ người phụ trách đánh giá plan. Plan tổng sở hữu điểm bàn giao giữa hai phân hệ. Hai plan thành phần sở hữu màn hình, trạng thái và dữ liệu của từng phân hệ.

**Đọc nhanh** · [Luồng và vai trò](#a-đặc-tả-yêu-cầu) · [Điểm bàn giao và dữ liệu](#b-thiết-kế-kỹ-thuật) · [Các đợt triển khai](#b5-các-đợt-triển-khai)

Nguồn đối chiếu · [Plan Công việc](TASK-MANAGEMENT-CHECKLIST.md) · [Rule Công việc](../../.agents/rules/TASK-MANAGEMENT-RULES.md) · [Plan Quy trình](WORKFLOW-CHECKLIST.md) · [Rule Quy trình](../../.agents/rules/WORKFLOW-RULES.md).

## A. Đặc tả yêu cầu

### A.1. Một việc được giao, nhận và thực hiện như thế nào?

| Đường vào | Ví dụ | Đi đến đâu? |
| --- | --- | --- |
| **Yêu cầu hỗ trợ** | Kinh doanh nhờ đổ mực máy in | Gửi thẳng cho nhân sự hoặc phòng tiếp nhận. Dùng để thử trước. |
| **Chỉ đạo trong thẩm quyền** | Tổng giám đốc (TGĐ) giao HCNS hoàn tất kiểm kê quý | Tạo việc có người giao, đầu ra, người/phòng chủ trì và căn cứ chỉ đạo. Nếu phát sinh chi ngoài phạm vi đã cho phép, trình phần phát sinh trước khi thực hiện phần đó. |
| **Đề xuất cần quyết định** | Nhân viên Kinh doanh đề nghị thuê đơn vị tổ chức sự kiện | Lập hồ sơ, tham vấn khi cần, duyệt theo phân cấp. Duyệt đủ mới giao triển khai. |

#### Giao và nhận việc chính

Ba đường vào ở trên cùng dùng cách giao nhận dưới đây. **Giao việc** xác định ai được yêu cầu làm. **Nhận việc** là lúc chính nhân viên xác nhận chịu trách nhiệm về đầu ra.

```mermaid
flowchart LR
    A["Người giao nêu đầu ra, đích nhận và hạn nếu có"] -->|Đích danh| B["Chờ nhận"]
    A -->|Gửi phòng| P["Chờ phân công"]
    P -->|Trưởng phòng chọn nhân viên| B
    B -->|Nhân viên nhận| W["Đang thực hiện"]
    B -->|Từ chối có lý do| R["Điều phối xem lý do"]
    R -->|Giao người khác| B
    W -->|Bàn giao có lý do| B
```

| Trên việc hiện gì? | Ai đến lượt? | Hành động và kết quả |
| --- | --- | --- |
| **Chờ phân công** | Trưởng phòng tiếp nhận có quyền điều phối | Các thành viên đủ quyền nhận thông báo về cùng một việc. Trưởng phòng chọn một nhân viên. |
| **Chờ nhận** | Nhân viên được giao | Xem đầu ra, người yêu cầu, hạn và điều kiện nghiệm thu. Nhận để bắt đầu hoặc từ chối kèm lý do để điều phối quyết định giao lại. |
| **Đang thực hiện** | Nhân viên đã nhận | Làm việc, thêm bằng chứng. Nếu đổi người khi đang làm hoặc cần bổ sung, quản lý ghi lý do và người mới phải nhận lại. Giữ mã việc, tệp và lịch sử. |
| **Báo xong** | Người thực hiện, sau đó là người nghiệm thu nếu có | Miễn nghiệm thu thì đóng ngay. Nếu cần nghiệm thu, người được chỉ định chấp nhận hoặc trả bổ sung. Khi bị trả, người làm bổ sung và báo lại. Giờ hoàn thành tính theo lần báo xong hợp lệ cuối. |

#### Khi người thực hiện cần áp dụng quy trình

**Phương án chờ đánh giá.** Quản trị hệ thống tạo và phát hành mẫu bằng [trình thiết kế sơ đồ](WORKFLOW-CHECKLIST.md#trình-thiết-kế-sơ-đồ-mẫu). Nhân viên chọn mẫu có sẵn khi mở hồ sơ. Việc chính giữ người chịu trách nhiệm về kết quả. Hồ sơ quy trình theo dõi một thủ tục cụ thể bên trong việc đó. Mỗi bước giao cho đúng người có quyền xử lý, kể cả khi người này thuộc phòng khác.

| Khi nào áp dụng? | Nhân viên thấy gì trên việc? |
| --- | --- |
| Chỉ có hướng dẫn thao tác cho một người | Ví dụ kiểm tra máy, đổ mực, in thử. Hiện hướng dẫn hoặc danh sách cần kiểm tra. Chỉ mở hồ sơ khi cần theo dõi thủ tục chính thức. |
| Đã biết quy trình bắt buộc từ lúc giao | Ví dụ cấp laptop theo mẫu “Bàn giao thiết bị”. IT cấu hình → người nhận ký nhận → người quản lý thiết bị kiểm tra biên bản. Nhân viên thấy mẫu và nút **Mở quy trình** ngay khi nhận việc. |
| Phát sinh trong lúc làm | Ví dụ Nam đang xử lý máy in thì phát hiện phải thay cụm trống ngoài phạm vi ban đầu. Từ chính việc đó, Nam nêu lý do, chọn mẫu được phép và gửi hồ sơ xin thay. Nếu thiếu quyền khởi tạo, chuyển điều phối xử lý. |

```mermaid
flowchart TD
    W["Nam · thực hiện việc sửa máy in"] --> Q{"Phải qua thủ tục chính thức?"}
    Q -->|Không| Z["Kiểm tra đầu ra và báo xong"]
    Q -->|Có| M["Mở hồ sơ từ việc đang làm"]
    M --> V["Người phụ trách bước xét hồ sơ hoặc thực hiện thủ tục"]
    V -->|Yêu cầu bổ sung| S["Người được yêu cầu bổ sung và gửi lại"]
    S --> V
    V -->|Đạt điều kiện cuối| C["Nam tiếp tục sửa và in thử"]
    C --> Z
    V -->|Từ chối hoặc hủy| R["Điều phối cùng Nam xử lý vướng mắc"]
    Z -->|Có nghiệm thu| J["Người nghiệm thu kiểm tra"]
    J -->|Trả có lý do| W
    J -->|Chấp nhận| F["Đóng việc"]
    Z -->|Miễn nghiệm thu| F
```

Trong ví dụ, trên việc hiển thị **“Người thực hiện: Nam”** và **“Đang chờ: trưởng phòng xét thay cụm trống”**. Nam vẫn làm được phần độc lập. Phần thay linh kiện chờ quyết định. Khi hồ sơ đạt, Nam nhận thông báo, tiếp tục trên cùng mã việc rồi báo xong theo điều kiện nghiệm thu ban đầu. Nếu bị từ chối, Nam và điều phối xem lý do, chọn phương án được phép để trình lại hoặc hủy việc có lý do. Hạn của việc giữ nguyên trong thời gian chờ.

### A.2. Ai phụ trách từng quyết định?

| Vai trò | Khi nào đến lượt? | Trách nhiệm và đầu ra |
| --- | --- | --- |
| **Tổng giám đốc** | Ra chỉ đạo hoặc đề xuất thuộc thẩm quyền TGĐ | Giao đầu ra cho cá nhân/phòng. Với đề xuất, duyệt, trả bổ sung hoặc từ chối. Theo dõi kết quả trong phạm vi được cấp. |
| **Giám đốc phụ trách / người được ủy quyền** | Quy chế giao đúng lĩnh vực, đơn vị và mức quyết định | Quyết định trong phạm vi được giao. Vượt thẩm quyền thì trình cấp tiếp theo. Xử lý thay phải có căn cứ và thời hạn. |
| **Trưởng phòng đề xuất** | Nhân viên phòng mình trình đề xuất | Kiểm tra nhu cầu, đầu ra và kinh phí. Duyệt cuối nếu đủ thẩm quyền, hoặc xác nhận đề nghị trình tiếp. |
| **Nhân viên đề xuất / người yêu cầu** | Phát sinh nhu cầu | Nêu đầu ra, đích nhận và hạn nếu có. Bổ sung khi được trả, nghiệm thu nếu được chỉ định. |
| **Người tham vấn** | Cần ý kiến chuyên môn, ví dụ Kế toán góp ý kinh phí | Ghi nhận xét và căn cứ. Nếu ý kiến bắt buộc, hệ thống chờ phản hồi trước khi chuyển duyệt. |
| **Trưởng phòng thực hiện / điều phối việc** | Việc đến hàng đợi của phòng | Chọn một người chủ trì. Theo dõi, giao lại khi người nhận từ chối, hoặc bàn giao khi đang làm và ghi lý do. |
| **Nhân viên thực hiện** | Được giao đích danh | Nhận hoặc từ chối có lý do. Thực hiện, mở thủ tục bắt buộc khi có, theo dõi bước đang chờ, báo xong và bổ sung khi bị trả. |
| **Người nghiệm thu** | Việc đã báo xong và yêu cầu nghiệm thu | Người yêu cầu hoặc quản lý trực tiếp bên yêu cầu kiểm tra đầu ra, chấp nhận để đóng hoặc trả có lý do. Nếu người yêu cầu giao đích danh cho mình và chọn Tôi nghiệm thu, chính người đó được xác nhận sau khi báo xong. |
| **Quản trị quyền/mẫu và điều phối hồ sơ** | Thiết lập tuyến, thiếu người, nghỉ việc hoặc vắng mặt | Quản trị hệ thống có quyền quản lý quy trình tạo, sửa và phát hành mẫu. Nhân viên gọi mẫu có sẵn. Điều phối chuyển giao có lý do cho người đủ thẩm quyền. Quyền quản trị không cho phép duyệt thay. |

Trưởng phòng có thể là người đề xuất, phòng gửi và phòng thực hiện có thể trùng nhau. Khi bước kiểm tra độc lập rơi vào cùng một người, phải chuyển người khác đủ thẩm quyền. Hai tài khoản của một nhân sự vẫn tính là một người.

### A.3. Một đề xuất đi qua các phòng như thế nào?

**Tuyến mẫu chờ duyệt** · Kinh doanh xin thuê dịch vụ sự kiện, HCNS chủ trì thực hiện. Sao Đỏ cần xác nhận cấp quyết định, hạn mức và trường hợp tham vấn ở A.5.

```mermaid
flowchart TB
    subgraph NV["Nhân viên đề xuất"]
        N["Gửi căn cứ, kinh phí, đầu ra và đích nhận"]
        S["Sửa theo yêu cầu rồi gửi lại"]
    end
    subgraph TV["Đơn vị chuyên môn"]
        V["Kế toán ghi ý kiến"]
    end
    subgraph TP["Trưởng phòng đề xuất"]
        Q{"Xét đề xuất"}
    end
    subgraph LD["Lãnh đạo theo phân cấp"]
        L{"GĐ phụ trách hoặc TGĐ xét theo tuyến"}
    end
    subgraph TH["Phòng thực hiện"]
        H["Việc chờ trưởng phòng HCNS phân công"]
        W["Nhân viên nhận việc và báo kết quả"]
    end
    N -->|Cần ý kiến| V
    V --> Q
    N -->|Miễn tham vấn| Q
    Q -->|Trong thẩm quyền và duyệt| H
    Q -->|Trình cấp trên| L
    L -->|Duyệt đủ cấp| H
    Q -->|Trả bổ sung| S
    L -->|Trả bổ sung| S
    S --> N
    Q -->|Từ chối| X["Kết thúc đề xuất, lưu lý do"]
    L -->|Từ chối| X
    H --> W
```

| Tình huống | Kết quả người dùng phải thấy |
| --- | --- |
| Gửi việc đổ mực cho cả phòng | Một việc ở “Chờ phân công”. Thành viên hoạt động có tài khoản và quyền xem nhận thông báo. Trưởng phòng giao Nam, Nam mới xác nhận nhận việc. Gửi đích danh Nam thì đi thẳng tới “Chờ nhận”. |
| TGĐ giao kiểm kê quý | Trưởng phòng thấy người giao, hạn, đầu ra và phân công nếu đích nhận là phòng. Sau pilot có thể mở rộng thành mục tiêu 10 khu vực, xem 6/10 khu vực đã đạt và mở 4 khu vực còn lại. |
| Hồ sơ đã duyệt, việc còn mở | Hồ sơ hiện “Đã duyệt” và liên kết tới việc khi đủ quyền. Việc hiện “Đang thực hiện” cùng tên người làm. Người duyệt không phải nhập lại phiếu giao việc. |
| Kết quả bị trả lại | Nam báo xong 15:20, bị trả vì bản in còn sọc, báo lại 16:10 và được nghiệm thu 09:00 hôm sau. Giờ hoàn thành là 16:10. Lịch sử giữ cả hai vòng xử lý. |

### A.4. Giao diện theo vai trò

| Vị trí | Cách nhìn và hành động chính |
| --- | --- |
| Bàn làm việc | “Yêu cầu hỗ trợ”, “Giao việc”, “Lập đề xuất” hiện theo quyền. Nhóm “Cần tôi xử lý” tách chờ duyệt, chờ nhận và chờ nghiệm thu. Bấm số lượng mở danh sách tương ứng. |
| Hồ sơ quy trình | Dải bước theo phiên bản mẫu, làm nổi bước hiện tại, người xử lý và quyết định tiếp theo. Bấm bước để xem ý kiến hoặc lý do bị chặn. |
| Công việc cá nhân/phòng | Trưởng phòng xem hàng đợi theo cột trạng thái. Nhân viên thấy tiến trình dưới tên việc. Khi cần quy trình, ngay dưới tiến trình hiện thủ tục, bước hiện tại và người đến lượt theo quyền xem. Lịch sử ghi các lần bàn giao. |
| Thông báo | Mở đúng hồ sơ/việc và trở về đúng tab, nhóm lọc và trang xuất phát. Danh sách và số đếm cùng phạm vi quyền. |

### A.5. Điều kiện nghiệm thu và quyết định cần chốt

| Mã | Điều người dùng có thể kiểm tra |
| --- | --- |
| NT1 | Tạo và đóng ticket khi chưa kích hoạt Quy trình. Gửi cả phòng tạo một việc, có một người chịu trách nhiệm sau phân công. |
| NT2 | TGĐ chỉ đạo trực tiếp trong thẩm quyền. Đề xuất vượt quyền qua đúng các cấp cần thiết. Bước thiếu người có lý do và người điều phối cụ thể. |
| NT3 | Góp ý, trả bổ sung, từ chối và duyệt là bốn kết quả phân biệt. Với mẫu tạo việc, chỉ quyết định cuối của tuyến đã đủ điều kiện sinh đúng một việc, kể cả gửi lặp. |
| NT4 | Người thực hiện, nghiệm thu và điều phối làm đúng vai. Quy trình cho phép người gửi duyệt khi được giao bước và tài khoản đang dùng đủ quyền. Với ticket, áp dụng ngoại lệ tự giao tại A.5 của plan Công việc. |
| NT5 | Xem được thời điểm báo xong, nghiệm thu, đóng và từng lần trả. Người chỉ có quyền làm việc xem đúng nội dung và tệp được giao. |
| NT6 | Từ thông báo, người dùng xác định được “đang ở bước nào, chờ ai, bấm gì tiếp” và quay về đúng nơi xuất phát. |
| NT7 | Trên cùng mã việc, làm được phần độc lập, thấy thủ tục đang chờ và chỉ báo xong khi điều kiện bắt buộc đạt. Hồ sơ thực hiện hoàn tất trả kết quả về đúng việc. |

| Quyết định cần chốt | Ai chốt? | Mốc cần có |
| --- | --- | --- |
| **D1.** Bảng loại đề xuất × đơn vị × mức chi × cấp duyệt cuối × tham vấn bắt buộc. Xác định tuyến độc lập khi trưởng phòng hoặc TGĐ tự đề xuất. | TGĐ/người phụ trách phân cấp và trưởng các phòng liên quan | Trước khi cấu hình mẫu |
| **D2.** Chọn phòng, nhân sự thử, người thay thế, căn cứ và thời hạn ủy quyền. Chốt chức danh nào được chỉ đạo và phạm vi giao. | Lãnh đạo phụ trách và HR | Nhóm thử trước đợt 1, thẩm quyền trước đợt 2 |
| **D3.** Chốt đầu ra, người nghiệm thu, một mẫu đề xuất, một đích nhận và cách xử lý thay đổi sau duyệt. | Trưởng phòng gửi và trưởng phòng thực hiện | Trước khi thử bàn giao |
| **D4.** Chọn một loại việc cần quy trình, một mẫu được phép, mốc phải chờ, người được mở và điều kiện cuối được tính là đạt. Chốt cách xử lý từ chối hoặc hủy. | Chủ quy trình nghiệp vụ và trưởng phòng thực hiện | Trước đợt thử thủ tục trong việc |

## B. Thiết kế kỹ thuật

### B.1. Trách nhiệm của mỗi phân hệ

| Nơi sở hữu | Hiện có | Phần đề xuất |
| --- | --- | --- |
| Công việc | Bốn bảng, phân công cá nhân/phòng, thông báo, bằng chứng, lịch sử và nghiệm thu. | Giữ ticket độc lập. Phân biệt nguồn hỗ trợ, chỉ đạo và đề xuất đã duyệt trên cùng danh sách. |
| Quy trình | Mẫu theo phiên bản, bước duyệt/thực hiện và lịch sử. Sơ đồ hỗ trợ chọn đường đi và trả bổ sung trên cùng hồ sơ. Mẫu tuần tự cũ có thể lập lại hồ sơ đã bị từ chối. | D1 xác định thẩm quyền chọn tuyến và lưu tham vấn. Mẫu tạo việc kết thúc bằng quyết định giao triển khai. Mẫu dùng trong lúc làm trả kết quả thủ tục về việc hiện có. |
| Bàn giao | Schema chưa có FK nối hai hồ sơ. | Một hồ sơ đủ điều kiện sinh tối đa một việc trong pilot. Quy trình sở hữu quyết định và phạm vi đã duyệt. Công việc sở hữu người làm và kết quả. |
| HR và phân quyền | Tài khoản, nhân sự, phòng, người phụ trách và quyền theo phân hệ. | Xác định người cụ thể cho từng bước theo công ty, quyền và thẩm quyền. Lưu người được chọn cùng căn cứ tại thời điểm phân công. |

### B.2. Thiết kế DB cần giữ

Các bảng trong sơ đồ đã có trong [Prisma schema](../../prisma/schema.prisma). Có hai quan hệ dự kiến theo hai mục đích riêng. Một hồ sơ nguồn có thể sinh một việc. Một việc có thể mở hồ sơ thực hiện trong khi làm. Trong đợt thử D4, mỗi việc chỉ yêu cầu một mẫu, có thể trình lại qua nhiều lần. Ticket thông thường để trống cả hai quan hệ.

```mermaid
erDiagram
    mau_quy_trinh ||--o{ ho_so_quy_trinh : "áp dụng phiên bản"
    ho_so_quy_trinh ||--o{ buoc_xu_ly_quy_trinh : "giao xử lý"
    ho_so_quy_trinh ||--o{ lich_su_quy_trinh : "lưu quyết định"
    ho_so_quy_trinh |o--o| cong_viec_ho_tro : "được duyệt để sinh việc"
    cong_viec_ho_tro |o--o{ ho_so_quy_trinh : "mở hồ sơ khi thực hiện"
    mau_quy_trinh |o--o{ cong_viec_ho_tro : "thủ tục bắt buộc nếu có"
    cong_viec_ho_tro ||--o{ lich_su_cong_viec : "lưu sự kiện"
    cong_viec_ho_tro ||--o{ tep_cong_viec : "có bằng chứng"
    cong_viec_ho_tro ||--o{ thong_bao_cong_viec : "báo người nhận"
```

| Đối tượng | Trường, khóa và ràng buộc đề xuất |
| --- | --- |
| Đầu việc | Thêm **nguon_giao** gồm HO_TRO, CHI_DAO, TU_DE_XUAT, mặc định HO_TRO cho dữ liệu cũ. Thêm **ho_so_quy_trinh_id INT NULL**. CHECK bảo đảm có FK khi và chỉ khi nguồn là TU_DE_XUAT. |
| Liên kết cùng công ty | FK (ho_so_quy_trinh_id, company_id) → quy_trinh.ho_so_quy_trinh(id, company_id), ON DELETE RESTRICT. UNIQUE (company_id, ho_so_quy_trinh_id) cho phép nhiều ticket độc lập với FK trống. Hai ID và vòng đời riêng. |
| Yêu cầu quy trình trên việc (D4) | Đề xuất FK tùy chọn **mau_thuc_hien_id** trên việc tới đúng phiên bản mẫu đã phát hành. Khi loại việc bắt buộc, ghi lúc giao. Khi phát sinh, kiểm thẩm quyền rồi ghi lý do và mốc chặn, kể cả khi chưa thể gửi hồ sơ. |
| Hồ sơ mở khi làm (D4) | Thêm **cong_viec_dang_thuc_hien_id** tùy chọn trên hồ sơ, FK cùng công ty về việc, hạn chế xóa. Lưu một lần gửi đang mở cho cặp việc–mẫu, các lần từ chối/trình lại vẫn có lịch sử. Server ràng buộc đúng phiên bản và mục đích mẫu. Hồ sơ nhánh này không thể làm hồ sơ nguồn sinh việc mới. |
| Dữ liệu bàn giao được duyệt | Chốt tiêu đề, đầu ra, phần nội dung được chia sẻ, nhân sự/phòng nhận, hạn tùy chọn và chế độ/người nghiệm thu khi trình. Việc lấy dữ liệu từ bản duyệt cuối. Bắt đầu mặc định khi sinh việc. |
| Người yêu cầu, người quyết định | nguoi_yeu_cau_id lấy từ nhân sự gửi hồ sơ hoặc người giao chỉ đạo. tai_khoan_tao_id ghi tài khoản của thao tác sinh việc. Hai lịch sử ghi nguồn, nhân sự và tài khoản thực hiện. Luồng tự gửi ticket vẫn xác định người yêu cầu từ phiên. |
| Mẫu và các vòng duyệt | Phiên bản mẫu đã phát hành bất biến. Trước khi code, đặc tả ở plan Quy trình cách lưu dữ kiện phân tuyến, phiên nội dung, ý kiến, người và căn cứ ủy quyền. Trả bổ sung giữ dấu vết vòng cũ, mở vòng mới và xét lại theo nội dung thay đổi. |
| Ngoài pilot | Một mục tiêu nhiều việc con cần thiết kế quan hệ riêng. Thay ngân sách/đầu ra sau khi đã sinh việc phải trình phần điều chỉnh, liên kết quyết định với việc gốc. Pilot khóa phần đã duyệt và chưa tự tạo việc từ hồ sơ điều chỉnh. |

Chi tiết trường, index và lịch sử do [plan Công việc](TASK-MANAGEMENT-CHECKLIST.md#thiết-kế-db-cần-giữ) và [thiết kế Quy trình](../THIET-KE-QUY-TRINH.md) sở hữu.

### B.3. Quyền, bàn giao và xử lý lỗi

| Thời điểm | Điều kiện và cách xử lý |
| --- | --- |
| Gửi, tham vấn, duyệt | Kiểm quyền trên cùng tài khoản, nhân sự hoạt động, đúng công ty, phạm vi hồ sơ và bước. Quy trình hiện dùng WORKFLOW với VIEW và quyền tương ứng. Tham vấn và chỉ đạo cần thiết kế quyền riêng hoặc ánh xạ quyền hiện có theo D1–D2. |
| Thiếu người hoặc người xử lý vắng mặt | Giữ bước bị chặn, hiện lý do và đầu mối điều phối. Kiểm lại hiệu lực ủy quyền khi xử lý. Khi chuyển giao, ghi lý do cùng người cũ và người mới. Đối chiếu người nhận và quyền của họ tại bước. |
| Duyệt cuối, sinh việc | Khóa hoặc kiểm phiên bản hồ sơ và bước. Với mẫu cho phép bàn giao, server kiểm lại đích nhận, quản lý hai bên, người nghiệm thu và dữ liệu trong quyết định. Ghi quyết định, việc, lịch sử và thông báo nội bộ cùng transaction. Người duyệt không vì thế có quyền tạo ticket tùy ý. |
| Gửi lặp, lỗi giữa chừng | Dùng FK unique ngoài khóa chống gửi lặp hiện có theo tài khoản. Nếu lần trước đã commit, trả kết quả đã ghi theo quyền xem. Lỗi trước commit thì rollback cả quyết định cuối, giữ hồ sơ ở bước chờ và cho phép thử lại. |
| Điều kiện thực hiện (D4) | Server kiểm quyền trên việc và quyền mở mẫu. Khóa việc khi gắn yêu cầu, mở hồ sơ, nhận kết quả hoặc báo xong. Dùng khóa chống gửi lặp và ràng buộc duy nhất cho lần đang mở. Kiểm lại ngay lúc báo xong: có yêu cầu bắt buộc thì phải có kết quả đạt của đúng việc và phiên bản mẫu. Chặn cả khi chưa mở, đang chờ, bị trả, từ chối hoặc hủy. |
| Kết quả thủ tục (D4) | Lưu quyết định, sự kiện trên việc và thông báo đúng một lần trong cùng giao dịch. Kết quả đạt mở phần phụ thuộc. Giữ người phụ trách hiện tại, hạn và các mốc báo xong/nghiệm thu. Khi bàn giao việc, cập nhật người nhận thông báo theo quyền hiện hành; người xử lý bước hồ sơ chỉ đổi khi có chuyển giao bên Quy trình. Hủy việc chính thì dừng bước phụ thuộc theo quyền và lý do, bảo toàn lịch sử. |
| Nhận, bàn giao, nghiệm thu | Áp dụng SUPPORT_TASK, phạm vi và trạng thái ở plan Công việc. Gửi người thì xác định phòng từ HR. Gửi phòng thì chờ trưởng phòng đủ quyền phân công. Sau bàn giao người mới phải nhận lại. Không hạ yêu cầu nghiệm thu đã bắt buộc. |
| Liên kết và tệp | Chỉ hiện liên kết khi được xem đích, kiểm quyền lại trên URL. Bằng chứng tải lên theo việc, xem/tải xuống qua luồng tệp riêng. Không tự chép hồ sơ kinh phí sang ticket hoặc chia sẻ tệp công khai. Tệp đề xuất nếu cần phải đặc tả riêng trước khi mở mẫu. |
| Từ chối, hủy, kho | Từ chối hồ sơ nguồn thì chưa sinh việc. Từ chối hồ sơ mở trong khi làm giữ việc gốc để xử lý vướng mắc. Từ chối nhận việc đã duyệt cho phép điều phối giao lại. Hủy việc giữ quyết định và lý do. Mẫu thử loại trừ dòng vật tư và mọi tác dụng xuất kho ở bước duyệt cuối. Việc đổ mực chưa tự động trừ tồn. |

### B.4. Kịch bản kiểm chứng

| Ca | Dữ liệu thử và kết quả đối chiếu |
| --- | --- |
| NT1 | Để tuyến tích hợp chưa kích hoạt, gửi cho người rồi cho phòng. Đếm số việc, người được báo và người được bấm nhận. |
| NT2 | Dùng nhân sự riêng cho TGĐ, trưởng phòng gửi/nhận và nhân viên. Thử chỉ đạo trực tiếp, đề xuất trong hạn mức, vượt hạn mức và thiếu người duyệt. Đối chiếu tuyến với bảng D1. |
| NT3 | Thử tham vấn, trả bổ sung, từ chối và duyệt cuối. Duyệt đồng thời hai phiên, mất phản hồi sau commit, lỗi lúc tạo việc. Kiểm số việc theo FK và hai lịch sử. |
| NT4 | Thử hai tài khoản cùng một người, nhân viên ngoài phòng, người mất quyền và người thay mặt hết hạn trên giao diện lẫn Server Action. |
| NT5 | Chạy ví dụ 15:20 → 16:10 → 09:00, bàn giao và hủy sau duyệt. Kiểm giờ, lịch sử, tệp, FK cùng công ty và thử URL của đối tượng không có quyền. |
| NT6 | Từng vai mở thông báo trên điện thoại và máy tính. Thử một việc bị trả và một hồ sơ bị chặn, đối chiếu số đếm, hành động và đường quay lại. |
| NT7 | Thử việc có mẫu bắt buộc và việc phát sinh giữa chừng. Bấm báo xong trước khi mở, khi đang chờ và khi bị từ chối. Thử bổ sung, giao người khác, trình lại, duyệt cùng lúc với báo xong và gửi lặp. Kiểm đúng một việc, giữ hạn, đủ vòng lịch sử và chỉ nghiệm thu việc sau khi người làm báo xong. |

### B.5. Các đợt triển khai

| Đợt | Người chủ trì và sản phẩm bàn giao | Điều kiện qua đợt |
| --- | --- | --- |
| **1 · Thử Công việc độc lập** | Hai trưởng phòng, người yêu cầu, người làm, người nghiệm thu chạy ca đổ mực. Quản trị cấp quyền cho nhóm thử đã chọn. | Có xác nhận vận hành NT1 và phần ticket của NT4–NT6. Có thể bắt đầu trước khi duyệt Quy trình. |
| **2 · Duyệt thiết kế Quy trình** | Lãnh đạo chốt D1. HR và lãnh đạo chốt D2. Hai trưởng phòng chốt D3. Nhóm ERP mô phỏng một tuyến ngắn và một tuyến lên TGĐ. | Người phụ trách duyệt plan Quy trình, phạm vi thử chỉ đạo, mẫu đề xuất và thẩm quyền. |
| **3 · Thử chỉ đạo và liên kết** | Nhóm ERP triển khai trên môi trường riêng sau duyệt. Các vai ở A.2 thử hồ sơ thuận, trả lại, thiếu người, mất quyền và gửi trùng. | NT1–NT6 đạt và có xác nhận của người dùng hai phòng cùng người duyệt đại diện. |
| **3b · Thử quy trình trong việc** | Sau khi D4 được chốt, trưởng phòng thực hiện, nhân viên và người xử lý bước thử ca thay cụm trống từ việc đang mở. | NT7 đạt, người dùng nhận diện được ai đang giữ bước và ai chịu trách nhiệm kết quả. |
| **4 · Mở rộng** | Lãnh đạo chọn mục tiêu, việc con, phối hợp, phụ thuộc, định kỳ hoặc báo cáo. Chủ kho đánh giá riêng sự kiện ghi nhận xuất dùng. | Chốt phạm vi và tiêu chí riêng theo từng hạng mục. [Plan báo cáo tuần](WEEKLY-REPORT-CHECKLIST.md) |

- [x] Lập bản điều phối, đối chiếu hai plan, rule và Prisma schema.
- [ ] Xác nhận D1–D4 theo đợt, người phụ trách, mẫu thử. Đồng bộ chi tiết đã duyệt vào đúng plan sở hữu.
- [ ] Trước migration, sao lưu DB và tệp riêng, khôi phục trên DB cách ly. Thử migration bổ sung với mặc định cho ticket cũ. Kiểm số lượng, FK, quyền, lịch sử và mở lại tệp mẫu.
- [ ] Chỉ bật mẫu liên kết cho nhóm pilot sau khi thử khôi phục và chạy các ca NT. Khi cần dừng, ngừng phát sinh mới, giữ và đối soát các cặp hồ sơ–việc đã ghi.
- [ ] Nghiệm thu nghiệp vụ từng đợt. Chưa có kết quả thử liên phân hệ trong lần lập plan này.
