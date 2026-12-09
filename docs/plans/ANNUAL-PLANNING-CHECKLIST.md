# Kế hoạch năm — MVP

**08/12/2026 · Bản dùng thử trên SGDERP local.** Trưởng phòng lập kế hoạch theo từng mục. Giám đốc duyệt toàn bộ bản trình trước khi giao việc có hiệu lực. Đợt thử dùng sheet `2026` của HCNS. [Quy tắc nghiệp vụ](../../.agents/rules/ANNUAL-PLANNING-RULES.md) · [Báo cáo đối chiếu trước triển khai](../strategy/DANH-GIA-KE-HOACH-NAM-MVP.md)

## A. Đặc tả yêu cầu

### A.1. Phạm vi bản đầu

Một phòng có một kế hoạch trong mỗi năm. Trưởng phòng có thể bắt đầu bằng bảng trống, thêm nhóm lồng nhau hoặc thêm trực tiếp một việc, nhập giải pháp, đầu ra, thời gian, điều kiện, hạn cụ thể và người dự kiến thực hiện. Lãnh đạo tổng hợp được các kế hoạch trong phạm vi của mình. Nhóm trong bảng phục vụ sắp xếp nội dung và độc lập với cơ cấu nhân sự.

**Kịch bản demo MVP.** Trưởng phòng báo xong hạng mục khi các việc con đã hoàn thành hoặc khi hết kỳ và xác nhận không có việc phát sinh. Tổng giám đốc nhận thông báo, xem kết quả và chọn một trong hai nhánh. Bước nghiệm thu cuối hạng mục còn chờ triển khai.

| Quyết định của Tổng giám đốc | Kết quả cần thấy trong demo |
| --- | --- |
| **Nghiệm thu** | Hạng mục chuyển từ **Chờ Tổng giám đốc nghiệm thu** sang **Hoàn thành**. |
| **Trả bổ sung** | Tổng giám đốc ghi lý do. Hạng mục về **Đang thực hiện**. Trưởng phòng đọc lý do, bổ sung kết quả và trình lại trên cùng hạng mục. Tổng giám đốc nhận thông báo để xét lượt mới. |

### A.2. Vai trò và cách cập nhật

| Người dùng | Trách nhiệm |
| --- | --- |
| Trưởng phòng được cấp quản lý | Nhập và sửa bản nháp của phòng mình, xác nhận quỹ điểm nếu cần, chọn người dự kiến, trình và nhận yêu cầu sửa. Sau khi duyệt có thể phân công, đổi người, theo dõi hoặc chia thêm việc thực hiện. |
| Giám đốc được cấp duyệt | Đọc toàn bộ bản trình, duyệt hoặc trả về Nháp kèm lý do. Người trình không tự xét được bằng tài khoản khác của cùng nhân sự. Người vừa duyệt có thể xem lại bản đã duyệt. |
| Tổng giám đốc | Nhận thông báo khi hạng mục năm được báo xong, nghiệm thu kết quả hoặc trả bổ sung. Luồng cuối kỳ đã chốt, chờ triển khai. |
| Người nhận việc | Sau khi có hiệu lực, xem việc được giao và ngữ cảnh nhánh, cập nhật trạng thái, kết quả, vướng mắc hoặc chia tiếp thành việc nhỏ. Có thể tự nhận việc con hoặc để phòng phân công. |
| Người xem toàn công ty | Xem các kế hoạch có hiệu lực trong công ty. Quản trị viên cấu hình quyền tại Vai trò. |

### A.3. Giao diện và luồng sử dụng

```mermaid
flowchart LR
    A["Trưởng phòng nhập bản nháp"] --> B["Trình giám đốc"]
    B -->|Trả kèm lý do| A
    B -->|Duyệt| C["Kế hoạch có hiệu lực"]
    C -->|Đã giao| D["Việc của tôi"]
    C -->|Chưa giao| E["Việc phòng ban"]
    E -->|Trưởng phòng giao| D
    D --> F["Cập nhật kết quả hoặc chia việc con"]
    F -->|Việc con cần giao| E
```

- [x] Hạng mục được giao mở từ **Đến lượt tôi** hoặc danh sách **Việc từ kế hoạch** trong Công việc. Quay lại giữ nguồn, bộ lọc và trang.
- **Kế hoạch năm** trên menu chính (`/plans`) cho chọn năm, mở kế hoạch hoặc tạo bản nháp. Khi danh sách trống, trang giải thích ai được xem nháp và khi nào kế hoạch xuất hiện theo quyền của người đang đăng nhập. Tìm kiếm không có kết quả hiện thông báo riêng. Mở một kế hoạch để nhập mục, chọn người, rà điểm, trình hoặc xét duyệt theo quyền.
- Trang tổng hợp cho lãnh đạo xem kế hoạch chờ duyệt, việc quá hạn và việc có vướng mắc theo năm và phạm vi của tài khoản. Chọn một nhóm để xem danh sách rồi mở đúng kế hoạch hoặc đầu việc. Mỗi bản mà tài khoản được phép duyệt có nhãn **Mở để duyệt**.
- **Việc của tôi** (`/tasks`) hiển thị việc kế hoạch đã giao. **Việc phòng ban** (`/tasks/department`) mặc định đưa việc đang chờ giao hoặc cần giao lại lên để quản lý xử lý. Cả hai đọc cùng mục và mở cùng chi tiết. Ticket và kế hoạch có bộ lọc và quyền riêng.
- Một việc có thể có người chịu trách nhiệm và các việc con. Bản thử phân biệt *Chưa cập nhật*, *Chưa thực hiện*, *Đang thực hiện*, *Hoàn thành*. Mở lại cần lý do. Việc con nằm trong nhánh của nó để tránh đếm hai lần.
- Ở bản Nháp, trưởng phòng chọn **Thêm nhóm**, **Thêm đầu việc** hoặc bấm vào tên mục để thấy **Sửa mục** và **Gỡ mục** cạnh nhau. Khi còn mục con đang dùng, nút gỡ bị khóa. Phần **Các mục con** ghi số con trực tiếp và cho mở từng con để chuyển sang mục cha khác hoặc gỡ. Có thể khôi phục từ **Đã gỡ**. Ở bản Chờ duyệt, trưởng phòng thấy các nút bị khóa và ghi chú giải thích trên bảng lẫn trong chi tiết mục. Khi người duyệt chọn **Trả bổ sung**, trưởng phòng được chỉnh sửa lại. Khi kế hoạch có hiệu lực, trưởng phòng có thể phân công và tạo việc con triển khai. Sửa bản kế hoạch chính thức theo phiên bản là bước mở rộng.
- Cột **Lịch theo tháng** dùng chung trục tháng 1–12 và hiển thị nhãn thời gian ở từng hàng. Các tháng liền nhau nối thành một thanh, tháng rời thành các đoạn riêng. Hạn trong năm có dấu hình thoi tại tháng đến hạn và ngày cụ thể bên dưới. Hạn ngoài năm hiện ngày. Lịch tự do hiện nguyên văn và mục chưa có lịch hiện dấu gạch. Phần chi tiết giữ lịch nguồn. Bố cục tham khảo cách đặt thanh thời gian bên cạnh danh sách của Microsoft Project. [Microsoft Project – Gantt Chart view](https://support.microsoft.com/en-gb/project/work-with-the-gantt-chart-view)
- Trong biểu mẫu tạo hoặc sửa, chọn các tháng rồi **Lưu** để cập nhật thanh kế hoạch. Có thể tiếp tục nhập lịch bằng chữ. Khi kế hoạch có hiệu lực, người quản lý chọn người ở cột **Người thực hiện** và lưu ngay trên dòng việc cần giao.

#### Nghiệm thu hạng mục năm · đã chốt, chờ triển khai

```mermaid
flowchart TD
    A["Các việc con thuộc phạm vi phải làm đã xong"] --> C["Người phụ trách báo xong hạng mục"]
    B["Đã hết kỳ và người phụ trách xác nhận không có phát sinh cần xử lý"] --> C
    C --> D["Tổng giám đốc nhận thông báo và xem kết quả"]
    D -->|Nghiệm thu| E["Hoàn thành"]
    D -->|Trả bổ sung kèm lý do| F["Đang thực hiện · trưởng phòng bổ sung kết quả"]
    F -->|Trình lại cùng hạng mục| C
```

Việc, phiếu và hồ sơ gắn để thống kê giữ trạng thái tại nguồn. **Đề xuất chờ đánh giá:** khi báo xong, gom các việc còn mở cho trưởng phòng rà một lần. Chỉ nhắc người phụ trách dòng cần cập nhật.

**Sau demo đầu** sẽ xem xét tình huống hủy hồ sơ giữa chừng, đối chiếu đóng góp khi hủy và đề xuất gom việc tồn để nhắc người liên quan.

### A.4. Dữ liệu khởi đầu

| Nguồn khảo sát | Quyết định |
| --- | --- |
| HCNS, F02, `3. KH P.HCNS 2026.xls` | Nhập thử sheet tên chính xác `2026`, dòng 8–39, đối chiếu tổng tại R40. Giữ 7 nhóm, 22 việc, nguồn file/sheet/vùng ô và điểm gốc. Dòng 23 ghi “Báo cáo năm 2024”, cần trưởng phòng rà. Sheet khác cũng ghi năm 2026 được giữ riêng. |
| KHĐT, F01, sheet `KH2026` | Đã khảo sát. Kiểm lại tổng nhóm P19/P24/P37 trước khi nhập. Phụ lục vốn/dự toán tham khảo trong tệp nguồn. |
| QLDA, F03, PDF 4 trang | Đã khảo sát. Đối chiếu ngày và nhóm điểm Môi trường trước khi nhập. |
| Kế hoạch 2025, sheet ẩn, tổng kết năm, mô tả việc | Dùng để tham khảo. Người, trạng thái, kết quả và hạn thực tế do người phụ trách nhập. |

Tháng tô màu và chu kỳ từ nguồn giữ dưới dạng diễn giải. Chỉ nhập hạn ngày khi có ngày cụ thể. Tệp được lưu cục bộ, nhận dạng bằng hash. [Khảo sát chín tệp, bản PDF cục bộ](../../outputs/phan-tich-ke-hoach-20261201/bao-cao-phan-tich-ke-hoach.pdf)

### A.5. Tiêu chí nghiệm thu

| Mã | Hành vi cần đạt |
| --- | --- |
| KH01 | Chạy lại nhập thử giữ nguyên ID, dữ liệu nháp và nguồn từng mục. Chữ ký hoặc màu ô không tự trở thành người nhận, kết quả hay hạn ngày. |
| KH02 | Tạo tay từng mục, sửa khi nháp, trình, trả có lý do, sửa và trình lại. Chỉ người đủ quyền độc lập mới duyệt được. |
| KH03 | Trước khi duyệt, nhân viên chưa thấy nháp/chờ duyệt trong danh sách hoặc khi mở URL. Sau duyệt hiện đúng nguồn và có thể mở từ chuông theo quyền hiện hành. |
| KH04 | Một lần phân công chuyển mục chờ từ hàng đợi phòng sang danh sách cá nhân. Thu hồi quyền/chuyển phòng được kiểm tra khi đọc và ghi. |
| KH05 | Người nhận tách việc lớn, tự nhận hoặc để trống. Cha giữ người chịu trách nhiệm. Thống kê tổng đầu việc chỉ tính một lần cho mỗi nguồn. |
| KH06 | Hoàn thành có kết quả, mở lại có lý do, lịch sử có người và thời điểm. Nhập lại cùng thao tác hoặc hai người sửa cùng lúc không nhân đôi hay ghi đè im lặng. |
| KH07 | Điểm nguồn được bảo toàn; quỹ do quản lý xác nhận. Có thể giữ quỹ ở cha, chia đều hoặc chia thủ công. Khóa phần đã duyệt/hoàn thành và kiểm tra tổng tới 0,01 điểm. |
| KH08 | Thao tác được bằng giao diện ở màn hình rộng và điện thoại, kiểm tra người dùng chỉ có quyền kế hoạch, có cả quyền ticket hoặc bị thu hồi quyền. |
| KH09 | Trưởng phòng dùng AI khi lập nháp theo mục tiêu hoặc khi nhập một đầu việc. Chọn/sửa cha và con, kiểm tra tỷ lệ hoặc điểm rồi lưu một lần. Hệ thống chia đủ quỹ theo con đã chọn, kiểm tra phạm vi và tránh ghi trùng. |
| KH10 | Theo một trong hai căn cứ tại A.3, báo xong chuyển hạng mục sang chờ Tổng giám đốc nghiệm thu. Chỉ sau khi duyệt mới hiện Hoàn thành. Trả bổ sung cho phép trình lại. Hết hạn mà chưa xác nhận vẫn giữ trạng thái hiện hành. |
| KH11 | Một hồ sơ hợp đồng dừng ở Kế toán hiện một lần tại hạng mục với trạng thái Đã hủy. Người lập đã xuất hợp đồng và Pháp chế đã thẩm định được ghi nhận phần đã làm. Bước Kế toán mới nhận được ghi là đã dừng. [Quy tắc hủy hồ sơ](../../.agents/rules/WORKFLOW-RULES.md) |
| KH12 | Người lập chọn được các tháng liền nhau hoặc rời nhau, giới hạn lịch con theo các tháng của cha. Sửa nội dung khác giữ nguyên lịch nguồn đang lưu. |
| KH13 | Khi kế hoạch có hiệu lực, trưởng phòng chọn người trên dòng việc rồi lưu. Việc được cập nhật trong danh sách của người nhận và có thông báo như khi phân công trong chi tiết. |
| KH14 | Tổng quan theo năm mở đúng bản chờ duyệt và từng việc có hiệu lực cần theo dõi. Quá hạn căn cứ vào ngày hạn cụ thể. Việc đã xong hoặc đã gỡ ra khỏi hai danh sách theo dõi công việc. |

### A.6. Các phiên bản tiếp theo

Sau khi trưởng phòng và giám đốc dùng thử, xem xét AI chia việc trong giai đoạn thực hiện và mở một mẫu Quy trình đã phát hành từ việc hoặc việc con. Liên kết phục vụ thống kê và mở đúng hồ sơ nguồn. Có thể bổ sung ủy quyền cho trưởng bộ phận, sao chép năm, tự sinh kỳ, báo cáo, phiên bản điều chỉnh và chỉ tiêu công ty.

### A.7. Căn cứ lựa chọn và các điểm cần chốt

Asana và Odoo dùng việc con để chia đầu việc lớn. Jira cho phép cấu hình điều kiện khi đóng việc cha. Jira Service Management hỗ trợ gửi thông báo và chờ quyết định của người duyệt ở bước đã cấu hình. Sao Đỏ chọn Tổng giám đốc cho bước nghiệm thu hạng mục. Oracle cho cấu hình trọng số theo kế hoạch. MVP Sao Đỏ tách điểm nguồn và quỹ đã xác nhận, trưởng phòng có thể chọn chia điểm. [Asana Subtasks](https://help.asana.com/s/article/subtasks?language=en_US) · [Odoo Sub-tasks](https://www.odoo.com/documentation/19.0/applications/services/project/tasks/sub-tasks.html) · [Jira Configure sub-tasks](https://support.atlassian.com/jira-cloud-administration/docs/configure-sub-tasks/) · [Jira Service Management approvals](https://support.atlassian.com/jira-service-management-cloud/docs/what-are-approvals/) · [Oracle Goal Plans](https://docs.oracle.com/en/cloud/saas/talent-management/faugm/how-you-create-goal-plans.html)

Oracle cho quản trị viên bật duyệt trước khi giao mục tiêu, khóa bản đang trình và gửi cho cấp quản lý duyệt. Sao Đỏ chọn một lần trình cho toàn bộ kế hoạch phòng, người duyệt được chỉ định bằng quyền dành cho giám đốc. [Oracle – Duyệt trước khi giao mục tiêu](https://docs.oracle.com/en/cloud/saas/readiness/hcm/25c/tama-25c/25C-talent-mgmt-wn-f38851.htm)

#### AI hỗ trợ lập và theo dõi kế hoạch


**MVP — AI gợi ý hạng mục cho trưởng phòng lập bản Nháp.** Trưởng phòng nhập mục tiêu để gợi ý nhiều đầu việc hoặc bắt đầu từ tên và đầu ra của một việc đang soạn. AI gợi ý các việc con trực tiếp khi cần và ước lượng trọng số. Trưởng phòng bỏ các con không phù hợp, sửa nội dung hoặc trọng số. ERP tự tính lại điểm cho các con còn chọn theo quỹ của cha và chỉ lưu sau khi xác nhận. Nếu nhóm có quỹ còn lại, số này được chia đều cho các đầu việc mới đang chọn. Trưởng phòng có thể chỉnh quỹ từng đầu việc. Các việc đã lưu giữ phần điểm hiện tại. Microsoft Planner cũng dùng mục tiêu để gợi ý công việc. Việc chọn tài liệu hoặc kế hoạch cũ làm nguồn bổ sung của SGDERP dành cho đợt sau. [Nguyên tắc MVP](../../AGENTS.md#simple-is-the-best) · [Microsoft Planner – Tạo kế hoạch từ mục tiêu](https://support.microsoft.com/en-us/planner/copilot/create-a-plan-from-scratch-with-planner-agent)

Các phương án AI tiếp theo được xem xét sau khi thử luồng lập nháp với trưởng phòng. [Quy tắc dùng AI của dự án](../../AGENTS.md#de-xuat-ai-cho-moi-tinh-nang)

| Khi nào nên dùng | AI giúp ai và trả về gì? | Cách kiểm tra và đưa vào sử dụng |
| --- | --- | --- |
| **Khi chuẩn bị dữ liệu thử** | Trưởng phòng chọn sheet hoặc trang đã xác nhận. AI gợi ý dòng nào là nhóm, việc, đầu ra cần đạt và ghi lại ô hoặc trang làm căn cứ. Các dòng nhiều cách hiểu được đánh dấu để rà. | Có thể thử bằng đoạn trích hoặc bản chuyển đổi của tệp HCNS `.xls`. Chat hiện nhận `.xlsx` và PDF. Chức năng nhập thẳng vào bảng kế hoạch cần bổ sung riêng. [Định dạng tệp trong chat](../../src/lib/ai-attachments.ts) |
| **Khi nhân viên chia việc để thực hiện** | Người nhận chọn **Gợi ý việc con**. AI dùng mô tả, đầu ra của cha và các việc con đã có trong phạm vi được xem để đề xuất tên và đầu ra còn thiếu. Ví dụ `2026!C19` đã liệt kê lập danh sách khám, chọn đơn vị khám và giám sát/nghiệm thu. | Người dùng sửa, bỏ hoặc chọn từng dòng. ERP chỉ tạo các dòng được xác nhận, kiểm quyền chia việc và kiểm lại nhánh khi lưu để tránh tạo trùng. Giao người và đặt hạn theo thao tác hiện có. |
| **Khi có cập nhật thực tế** | Trưởng phòng hỏi “Tuần này việc nào đang vướng và cần tôi quyết định?”. ERP lấy đúng kỳ, trạng thái, hạn và các cập nhật được phép xem. AI gom các vướng mắc, dẫn về từng việc và nêu việc còn thiếu thông tin. | Bản tóm tắt chỉ đọc, có thể xem lại từng căn cứ. ERP tính quá hạn và số đếm. Khi chưa có cập nhật, hiển thị đúng tình trạng đó. |
| **Khi muốn chia lại quỹ trên nhánh đang thực hiện** | Trưởng phòng yêu cầu gợi ý tỷ lệ và lý do theo đầu ra của các việc con, sửa trực tiếp trên bản nháp của mình. | So với chia tay hoặc chia đều trên cùng nhánh. ERP kiểm tra phiên bản, phần điểm đã khóa, làm tròn và tổng trước khi người có quyền chốt. Chi tiết ở mục chia điểm ngay phía trên. |
| **Khi việc đã liên kết được với Quy trình** | Tại việc con, người thực hiện mô tả thủ tục cần làm. AI tìm trong các mẫu đã phát hành mà họ được dùng, giải thích vì sao mẫu phù hợp và điền nháp từ nội dung việc. | Dùng lại công cụ tìm mẫu và soạn hồ sơ. Phần cần bổ sung là liên kết về việc nguồn. Người dùng chọn mẫu, kiểm tra nội dung và quyết định gửi. Nếu chưa có mẫu phù hợp, báo rõ để người dùng xử lý tiếp. [Công cụ Quy trình](../../src/lib/ai-workflow.ts) |

Jira có thao tác gợi ý việc con từ thông tin việc cha, cho người dùng sửa và chọn trước khi tạo. Asana Smart Status cho chọn kỳ, tạo nháp theo yêu cầu rồi sửa hoặc bỏ trước khi đăng. Hai cách này phù hợp với việc thử AI ngay tại thao tác người dùng đang làm. Oracle xác nhận trợ lý có thể cập nhật giá trị trọng số khi được cấu hình. Việc suy ra tỷ lệ phù hợp từ mô tả của Sao Đỏ cần được thử với trưởng phòng. [Jira – Suggest child work items](https://support.atlassian.com/jira-software-cloud/docs/create-a-work-item-and-a-subtask/) · [Asana – Smart Status](https://help.asana.com/s/article/smart-status?language=en_US) · [Oracle – Update Goal Weights](https://docs.oracle.com/en/cloud/saas/readiness/hcm/26d/tama-26d/26D-talent-mgmt-wn-f51176.htm)

Trong pilot, so thời gian chia việc bằng tay với thời gian sửa và chọn đề xuất AI trên cùng tình huống. Ghi lại dòng được giữ, dòng trùng hoặc thiếu đầu ra. Dùng kết quả đó để quyết định có mở rộng. Thao tác thủ công vẫn thực hiện được khi AI chưa cấu hình hoặc hết hạn mức.

## B. Thiết kế kỹ thuật

### B.1. Hiện trạng và phạm vi tác động

Trang `/plans`, `/plans/[id]`, hai trang công việc và chuông dùng chung. Server Actions gọi trực tiếp Prisma trong transaction, lấy session và nạp quyền từ DB. Kết nối AI, thư viện tài liệu, nhân sự, phòng ban và tài khoản là hạ tầng hiện có.

### B.2. Thiết kế DB cần giữ

| Bảng | Dữ liệu và liên kết |
| --- | --- |
| `cong_viec.ke_hoach_nam` | Một bản cho mỗi công ty/phòng/năm. FK sang công ty, phòng, tài khoản trình/duyệt, tài liệu nguồn tùy chọn trong thư viện. Lưu trạng thái, phiên bản, thời điểm trình/xử lý và lý do trả. |
| `cong_viec.muc_ke_hoach` | Nhóm hoặc việc, FK đến kế hoạch, cha trong cùng kế hoạch và nhân sự thực hiện. Lưu đầu ra dự kiến, kết quả thực tế, nguồn, điểm nguồn, điểm phân bổ, phiên bản, trạng thái và cờ việc con triển khai. |
| `nhat_ky_hoat_dong`, `thong_bao_cong_viec` | Dùng lại audit và chuông. Mỗi thông báo kế hoạch trỏ tới bản kế hoạch hoặc một mục và một sự kiện. FK cùng công ty, điều kiện duy nhất và ràng buộc nguồn bảo vệ dữ liệu. |

```mermaid
erDiagram
    PHONG_BAN ||--o{ KE_HOACH_NAM : lap
    TAI_KHOAN ||--o{ KE_HOACH_NAM : trinh_duyet
    TAI_LIEU o|--o{ KE_HOACH_NAM : nguon
    KE_HOACH_NAM ||--o{ MUC_KE_HOACH : gom
    MUC_KE_HOACH o|--o{ MUC_KE_HOACH : cha
    NHAN_SU o|--o{ MUC_KE_HOACH : thuc_hien
```

Nguồn nhập giữ file/sheet/vùng ô ở từng dòng. Cột liên kết thư viện có thể để trống. Không cần một bảng tài liệu mới. [Schema](../../prisma/schema.prisma) · [Migration](../../prisma/migrations/20261202160000_ke_hoach_nam/migration.sql)

Bộ chọn tháng ghi vào `thoi_gian_nguon` khi người dùng thay đổi lịch. Phân công tại bảng dùng lệnh `assign` hiện có. Tổng quan đọc các mục theo quyền, ngày hạn và vướng mắc. Ba chức năng dùng schema hiện hành và giữ nguyên dữ liệu đã nhập khi mở trang. Thanh thời gian thực tế nằm ở đợt sau.

### B.3. Quyền và phạm vi

`ANNUAL_PLAN` cần `VIEW` làm nền. Trưởng phòng cần `MANAGE` và đúng người phụ trách phòng trong HR. Người thực hiện cần `UPDATE`, nhân sự đang làm việc, tài khoản hợp lệ và thuộc phòng hoặc nhánh con. Giám đốc cần `APPROVE` và nhân sự đang làm việc độc lập với người trình. `VIEW_ALL` đọc kế hoạch có hiệu lực cùng công ty. Tài khoản quản trị phân quyền trong `/roles`; migration chỉ đăng ký quyền trong danh mục. [Phạm vi phía server](../../src/lib/annual-plan-access.ts)

### B.4. Mutation, đồng thời và thông báo

**Khoảng cách cần xử lý cho KH10.** Bản thử hiện ghi hoàn thành trực tiếp khi có kết quả và mọi con đang dùng đã xong, rồi báo người quản lý phòng. Cần tách lần báo xong khỏi quyết định nghiệm thu, lưu căn cứ và thời điểm của từng lần, xác định đúng tài khoản Tổng giám đốc theo công ty và kiểm quyền khi duyệt hoặc trả. [Xử lý mục hiện tại](../../src/lib/annual-plan-mutations.ts)

Lệnh ghi kiểm tra quyền, quan hệ, trạng thái, phiên bản và ID yêu cầu trong cùng transaction. Ràng buộc bảo vệ cây, bản đã trình và điểm đã khóa. Trình báo các tài khoản có quyền duyệt độc lập. Trả lại hoặc duyệt báo trưởng phòng. Phân công có hiệu lực báo người nhận, việc con chờ giao báo người phụ trách. Chuông gộp theo hồ sơ/mục, mở đúng dòng, tính lại khả năng hành động theo quyền hiện tại. [Server Actions](../../src/actions/annual-plan.ts) · [Logic ghi](../../src/lib/annual-plan-mutations.ts)

**AI lập hạng mục.** Máy chủ đọc bản nháp đúng phòng do người dùng quản lý. Theo mục tiêu phòng, nội dung gửi gồm mục tiêu vừa nhập, năm, tên phòng, cùng cây nhóm/việc, kết quả cần đạt và lịch nguồn đang dùng. Khi người dùng đang soạn riêng một mục, AI đọc tên việc, đầu ra, năm và tên phòng. Lượt gợi ý dùng kết nối, model, hạn mức và sổ usage chung của tác vụ `DRAFT`. Gợi ý tạm nằm trong hộp thoại. Mỗi nhánh được chọn tạo thành một đầu việc và các việc con trực tiếp, dùng quan hệ cha–con và cột điểm phân bổ hiện có. Phần trăm và trọng số chỉ dùng khi xem trước. Máy chủ kiểm tra tổng các con theo đơn vị 0,01 điểm và quỹ của mục cha hiện có. Tất cả các dòng được chọn cùng lịch sử được lưu trong một transaction. Gửi lại cùng yêu cầu trả về kết quả đã lưu. [Sinh gợi ý](../../src/actions/annual-plan-ai.ts) · [Lưu hạng mục](../../src/lib/annual-plan-mutations.ts)

### B.5. Tài liệu nguồn và nhập dữ liệu

Đợt thử HCNS dùng script cục bộ từ tệp nguồn đã đối chiếu. Nhập toàn bộ cây và audit trong một transaction, chạy lại cùng nguồn nhận ra bản đã nhập. Kế hoạch cùng phòng/năm nhưng khác nguồn được giữ nguyên. Thao tác thường xuyên của trưởng phòng là nhập hoặc sửa trực tiếp trên giao diện.

### B.6. Các bước triển khai và kiểm chứng

- [x] Tạo hai bảng, bổ sung liên kết audit/chuông và danh mục quyền. Kiểm tra Prisma và áp bản migration lên PostgreSQL tách riêng.
- [x] Triển khai giao diện, thao tác nhập tay, duyệt độc lập, hai danh sách việc và chia điểm thủ công.
- [x] KH09 đã kiểm tra trên Chrome với PostgreSQL riêng và nhà cung cấp AI mô phỏng. Trên trang kế hoạch, trưởng phòng xem hai gợi ý, chọn và sửa một mục rồi xác nhận. Tải lại trang vẫn thấy đúng một mục mới. Đã kiểm tra quyền theo phòng, trạng thái, phiên bản, mục trùng, gửi lặp và lịch sử từng mục. [Ảnh màn hình dùng thử](../../outputs/plan-draft-ai-qa/goi-y-hang-muc.png) · [Kiểm thử gợi ý](../../tests/integration/annual-plan-ai.test.cjs) · [Kiểm thử lưu và vòng đời](../../tests/integration/annual-plan-lifecycle.test.cjs)
- [x] KH07 và KH09 đã thử cả hai đường tạo nhánh với AI mô phỏng. Đã kiểm tra việc đơn giản, chọn/bỏ con, chỉnh trọng số, quỹ chưa xác nhận, điểm lẻ, quỹ của nhóm, bản nháp thay đổi và gửi lặp. Các kiểm thử vòng đời và chuông kế hoạch đạt trên PostgreSQL riêng. [Ảnh tạo đầu việc kèm điểm](../../outputs/plan-ai-parent-children/tao-dau-viec-va-chia-diem.png)
- [ ] Trưởng phòng đánh giá độ hữu ích của đầu việc, việc con và trọng số từ model thật trên mục tiêu nghiệp vụ đã chọn.
- [x] Kiểm tra Server Actions với PostgreSQL tách riêng cho duyệt/trả/trình lại, cùng nhân sự khác tài khoản, phạm vi nhánh việc, chia điểm, khóa bản đã duyệt và xử lý đồng thời. Đã kiểm việc chuyển phòng, thu hồi quyền và cách ly công ty. [Kiểm thử vòng đời](../../tests/integration/annual-plan-lifecycle.test.cjs)
- [x] Phục hồi bản sao trước migration lên DB kiểm thử. Nhập lại hai lần từ sheet đã chọn ra đúng một bản nháp 29 dòng. 16 kiểm tra hồi quy Công việc trên bản phục hồi đạt.
- [x] Chuông dùng JWT và PostgreSQL thật trên DB thử. Đã kiểm tra đến đúng người, gộp riêng bốn nguồn, mở đúng mục, bộ lọc cần xử lý, đọc theo tài khoản và thu hồi quyền. [Kiểm thử chuông](../../tests/integration/annual-plan-notifications.test.cjs)
- [x] Áp migration kế hoạch trên local sau khi phục hồi thử bản sao. Đã nhập nháp HCNS số 1 và đối chiếu 7 nhóm, 22 việc, tổng 100 điểm ở cấp việc, 22 dòng có lịch nguồn và 30 bản ghi audit. Tại thời điểm nhập, bản nháp chưa có người nhận hoặc thông báo.
- [x] Chrome với ba tài khoản giả đã chạy qua nhập tay nhóm/việc, trình, duyệt, hai danh sách, chia việc con và cập nhật kết quả. Đã mở chi tiết ở chiều rộng 390 px và kiểm tra trở về đúng danh sách với bộ lọc đang dùng.
- [x] Kiểm tra TypeScript, ESLint và 18 ca điều hướng/phân quyền. Build Webpack trên bản sao dự án có các route kế hoạch, cá nhân và phòng ban. Next.js 16.4.0 đang phát cảnh báo bảo mật của phiên bản hiện dùng.
- [x] Đối chiếu dữ liệu local bằng truy vấn chỉ đọc. Bản nháp HCNS 2026 có người phụ trách đủ quyền lập/trình và có người duyệt độc lập đủ quyền. Tài khoản đủ cả năm quyền, ngoài phạm vi phụ trách phòng, thấy danh sách trống trước khi phòng trình. Đã kiểm tra bốn cách hiện hướng dẫn danh sách trống theo quyền, TypeScript và ESLint đạt.
- [x] Kiểm tra liên kết **Mở để duyệt** dẫn tới đúng bản trình và chỉ hiển thị khi tài khoản được xử lý bản đó. Đã kiểm tra thêm trường hợp chỉ đọc bản chờ duyệt và bản đã có hiệu lực.
- [x] Kiểm tra trên Chrome với dữ liệu mô phỏng. Khi chờ duyệt, nút thêm ở bảng và nút sửa, thêm con, gỡ hoặc khôi phục trong chi tiết bị khóa với trưởng phòng. Khi trả về Nháp, mở lại được biểu mẫu sửa. Người chỉ duyệt thấy hai nút xét duyệt.
- [x] Kiểm tra **Gỡ mục** trong bản Nháp trên Chrome. Mục cha có một con đang dùng và một con đã gỡ hiển thị đúng một con cần xử lý. Mục lá mở xác nhận đúng tên, bấm Hủy giữ nguyên dữ liệu. Mục đã gỡ hiển thị **Khôi phục mục**.
- [x] Đọc được tháng của cả 22 lịch có nội dung trong 24 đầu việc đang dùng của kế hoạch HCNS số 1 bằng truy vấn chỉ đọc. Hai việc còn lại chưa nhập lịch. Trên Chrome rộng 390, 1440 và 1580 px, đã kiểm tra thanh cả năm, tháng rời, hạn trong/ngoài năm, lịch chữ, mục trống và lịch nguồn trong chi tiết. [Ảnh bảng với bảy đầu việc mô phỏng](../../outputs/annual-mvp-run/screens/05-lich-12-thang.png)
- [x] KH12 · Chrome với PostgreSQL thử nghiệm đã lưu tháng 2, 3 và 5 trong lịch cha từ tháng 2 đến tháng 5. Sửa đầu ra của một việc có lịch bằng chữ giữ nguyên chuỗi nguồn. Đã kiểm tra 4.096 tổ hợp tháng, thêm con ngoài kỳ và thu hẹp kỳ cha. [Ảnh chọn tháng](../../outputs/annual-three-qa/chon-thang.png) · [Kiểm thử lịch](../../tests/unit/annual-plan-schedule.test.ts)
- [x] KH13 · Trưởng phòng đã giao một việc con ngay trên dòng, tải lại vẫn thấy người mới. PostgreSQL thử nghiệm ghi đúng một thông báo giao việc và người nhận mở được chi tiết. Đã kiểm tra điều khiển trên điện thoại rộng 390 px. [Ảnh giao việc](../../outputs/annual-three-qa/giao-viec-dien-thoai.png)
- [x] KH14 · Giám đốc đã mở ba bộ lọc, đi từ danh sách vướng mắc đến đúng mục rồi quay lại đúng bộ lọc. Kiểm tra ngày hạn theo giờ Việt Nam, trạng thái, năm, quyền xem từng việc và cách ly công ty trên PostgreSQL thử nghiệm. [Ảnh tổng quan](../../outputs/annual-three-qa/tong-quan-lanh-dao.png) · [Kiểm thử theo quyền](../../tests/integration/annual-plan-lifecycle.test.cjs)
- [ ] Trưởng phòng và giám đốc nghiệm thu bằng tài khoản được người quản trị cấp quyền.
- [ ] KH10 · Demo duyệt ngay. Nhân viên hoàn thành các việc con, trưởng phòng báo xong, Tổng giám đốc nhận thông báo và duyệt. Kiểm tra trạng thái chờ trước khi duyệt và **Hoàn thành** sau khi duyệt. Chỉ Tổng giám đốc có thẩm quyền nghiệm thu hạng mục.
- [ ] KH10 · Demo trả bổ sung. Dùng hạng mục đã hết kỳ mà không có việc phát sinh. Kiểm tra hạng mục chỉ sang chờ sau khi trưởng phòng xác nhận và báo xong. Tổng giám đốc trả kèm lý do → trưởng phòng thấy lý do, bổ sung và trình lại → Tổng giám đốc nhận thông báo và duyệt. Kiểm tra mã hạng mục giữ nguyên và lịch sử có đủ cả hai lượt xét.
- [ ] KH10 · Sau demo, kiểm thử gián đoạn kết nối và gửi lại cùng yêu cầu để bảo đảm mỗi quyết định chỉ được ghi một lần.
- [ ] KH11 · Sau demo, đối chiếu một hồ sơ hợp đồng đã hủy với lịch sử thực hiện. Hai nhân sự có kết quả, một lượt chờ dừng, tổng hồ sơ hủy bằng một kể cả khi cùng nguồn được hiển thị ở nhiều nơi.

### B.7. Checklist và bằng chứng

**Giao diện chạy thật.** [Bảng HCNS 2026 sau khi nhập 29 dòng](../../outputs/annual-mvp-run/screens/04-hcns-2026.png) chụp trên bản sao kiểm thử, ở trạng thái Nháp. Ba ảnh bên dưới minh họa luồng thao tác của từng vai trò bằng nhân sự và đầu việc thử.

| Trưởng phòng nhập bản nháp | Giám đốc xem và duyệt | Nhân viên nhận việc |
| --- | --- | --- |
| [Mở ảnh bản nháp](../../outputs/annual-mvp-run/screens/01-ban-nhap.png) | [Mở ảnh màn hình duyệt](../../outputs/annual-mvp-run/screens/02-giam-doc-duyet.png) | [Mở ảnh Công việc của tôi](../../outputs/annual-mvp-run/screens/03-viec-cua-toi.png) |

[Báo cáo phân tích thiết kế và đối chiếu](../strategy/DANH-GIA-KE-HOACH-NAM-MVP.md). Hai bộ ảnh dưới là phác thảo trước triển khai. Ảnh nhân viên dùng AI để chia việc con minh họa phương án cho phiên bản sau.

| Ảnh phác thảo v2 | Tình huống minh họa |
| --- | --- |
| [01 — Tổng hợp kế hoạch các phòng](../../outputs/ke-hoach-mvp/2026-12-02/01-tong-hop-cac-phong-v2.png) | Lãnh đạo chọn năm và mở kế hoạch phòng. Công việc của tôi và Việc phòng ban có lối vào riêng trong menu Công việc. |
| [02 — Trưởng phòng theo dõi việc cha và con](../../outputs/ke-hoach-mvp/2026-12-02/02-ke-hoach-phong-hcns-v2.png) | Người nhận ban đầu vẫn phụ trách đầu việc. Một trong hai việc con đã xong. Dòng còn chờ phân công có thao tác Giao người và trang có lối vào Việc phòng ban. |
| [03 — Nhân viên chọn việc con do AI gợi ý](../../outputs/ke-hoach-mvp/2026-12-02/03-cong-viec-cua-toi-v2.png) | Chi tiết việc hiển thị nguồn Kế hoạch HCNS 2026, cho thêm tay hoặc gọi AI. Hai trên ba gợi ý đang được chọn. Nút “Tạo 2 việc đã chọn” xác nhận các dòng muốn lưu. |

| Ảnh thiết kế ban đầu | Tình huống minh họa |
| --- | --- |
| [01 — Tổng hợp các phòng](../../outputs/ke-hoach-mvp/2026-12-02/01-tong-hop-cac-phong.png) | Giả định đã nhập ba kế hoạch 2026; chưa có cập nhật thực hiện, không hiển thị % giả |
| [02 — Bảng HCNS](../../outputs/ke-hoach-mvp/2026-12-02/02-ke-hoach-phong-hcns.png) | Nhóm từ nguồn và cách chia việc đề xuất; chưa giao nhân sự, thao tác Giao người ở từng dòng |
| [03 — Cá nhân cập nhật](../../outputs/ke-hoach-mvp/2026-12-02/03-ca-nhan-cap-nhat.png) | Tình huống giả định sau phân công; nội dung đang nhập chưa lưu, không phải kết quả thực tế của HCNS |
