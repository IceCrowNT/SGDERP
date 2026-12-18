# Soạn thảo, thẩm định và quản lý hợp đồng (PC01)

Cập nhật **17/12/2026**. Đã chốt [nghiệp vụ chính](../../.agents/rules/CONTRACT-MANAGEMENT-RULES.md#luồng-pc01), [quyền đọc](../../.agents/rules/CONTRACT-MANAGEMENT-RULES.md#quyền-đọc-hợp-đồng) và phạm vi năm bảng. **Giai đoạn 1 đã triển khai trên ERP local. Chưa nghiệm thu vận hành.** [Lộ trình tổng quan](../LO-TRINH-HOP-DONG-PC01.md) · [A. Đặc tả](#a-đặc-tả-yêu-cầu) · [Điểm còn mở](#các-quyết-định-trước-khi-triển-khai-pc01) · [B. Kỹ thuật](#b-thiết-kế-kỹ-thuật) · [Thiết kế DB](#thiết-kế-db-cần-giữ) · [Sáu mốc triển khai](#thứ-tự-triển-khai-đề-xuất)

[Sơ đồ PC01 mới](../../outputs/hop-dong-pc01-20261214/15-pc01-cap-nhat.svg) · [Bản PDF](../../outputs/hop-dong-pc01-20261214/15-pc01-cap-nhat.pdf) · [Xem báo cáo sai khác](../../outputs/hop-dong-pc01-20261214/doi-chieu-ban-ky.html) · [Thử vai trò Văn thư](../../outputs/hop-dong-pc01-20261214/doi-chieu-ban-ky.html#van-thu)

## A. Đặc tả yêu cầu

### Dùng thử giai đoạn 1

- Vào [Vai trò và phân quyền](http://localhost:4000/roles), chọn vai trò → **Hợp đồng**. Quản trị viên tự chọn quyền. Tám ô quyền độc lập, không tự gán cho ADMIN hoặc DEFAULT.
- [Sổ hợp đồng](http://localhost:4000/contracts) có ba phạm vi **Tất cả hồ sơ**, **Hồ sơ tôi lập**, **Chờ tôi xử lý**. Số lượng tính theo cùng bộ lọc. Tra cứu theo mã, số, tên, đối tác hoặc mã số thuế, lọc theo trạng thái, đối tác và ngày lập theo giờ Việt Nam. Mở hồ sơ rồi trở lại giữ bộ lọc và trang.
- Quyền **Lập hợp đồng** cần nhân sự đang làm việc, có phòng công tác. Khi tạo nháp chỉ bắt buộc tên, nếu nhập giá trị phải có tiền tệ. Chỉ người lập còn quyền được sửa nháp. Chưa tạo phiên bản, lượt, thông báo hay gọi AI ở bước này.
- Quyền **Đọc toàn bộ hợp đồng** chỉ mở rộng phạm vi đọc trong công ty. Sáu quyền nghiệp vụ còn lại dùng để xét phạm vi lượt. Thao tác thẩm định, ký và lưu trữ thuộc các mốc sau. Không tạo việc giả để lấp danh sách trống.

### Làm việc trên một hợp đồng

[Quy tắc PC01](../../.agents/rules/CONTRACT-MANAGEMENT-RULES.md) là căn cứ nghiệp vụ. Dùng mẫu thư viện Tài liệu hoặc tải tệp lên. Word chỉnh trong ONLYOFFICE. PDF cho đánh dấu, bình luận và thay tệp. Lưu nháp giữ nguyên số bản. Sau lần trình đầu, chỉ khi trình nội dung thay đổi mới có phiên bản mới.

| Người lập | Khi bấm trình | Người tiếp nhận để xử lý tiếp |
| --- | --- | --- |
| Nhân viên thuộc bộ phận | Qua trang duyệt Trưởng bộ phận rồi trang duyệt Trưởng phòng | Pháp chế sau khi đủ hai cấp |
| Nhân viên trực thuộc phòng | Qua Trưởng phòng | Pháp chế sau khi Trưởng phòng duyệt |
| Trưởng bộ phận | Tự ghi nhận duyệt cấp bộ phận | Trưởng phòng, sau đó Pháp chế |
| Trưởng phòng | Tự ghi nhận duyệt cấp phòng | Pháp chế |

**Trang Trưởng bộ phận.** Đề xuất dùng cùng bố cục và công cụ với trang Trưởng phòng. Hàng đợi riêng theo cấp, xem người lập, đúng bản trình, đánh dấu đoạn rồi duyệt hoặc trả kèm lý do. Bước tự duyệt vẫn xuất hiện trong lịch sử, không phải bấm thêm và không có thông báo chờ duyệt cho chính mình.

**Trả bổ sung và thẩm định lại.** Trước chốt mức 1, giải trình mà giữ V1 vẫn khởi động lại từ đầu trên V1. Sửa nội dung rồi trình V2 cũng bắt đầu lại từ đầu. Khi đang duyệt đồng thời, một yêu cầu sửa đóng đợt và trả về thương thảo. Sau thẩm định lại và xác nhận ổn định, mở đợt duyệt mới, giữ toàn bộ lịch sử.

[Khảo sát nghiệp vụ PC01](../strategy/MO-HINH-DU-LIEU-QUAN-TRI-VA-TICH-HOP-1OFFICE.md#4-cấu-trúc-sâu-và-tri-thức-ngầm-trong-quy-trình) · [Bộ ảnh PC01 cục bộ](../../outputs/hop-dong-pc01-20261214/xem-bo-anh.html). Ảnh 01–08 giữ để đối chiếu bố cục cũ. Sơ đồ 15 và ảnh 09–14, 16–17 đã theo luồng bốn vai trò. Khi có khác biệt, áp dụng quy tắc PC01 hiện tại.

### Đề xuất điền thông tin khi nhập hợp đồng

**Đưa vào dùng thử ở mốc 2, chưa triển khai.** Khi Nam tải Word hoặc PDF vào hồ sơ mới, ERP đọc tệp được phép xử lý, điền các ô trống cạnh văn bản và chỉ rõ nguồn. Nam bấm vào nguồn để xem đúng đoạn, sửa nếu cần rồi dùng nút lưu hoặc trình hiện có. Nếu lấy mẫu trống từ thư viện, chỉ đọc khi đã có nội dung. Không thêm một lượt duyệt AI.

| Nguồn | Dữ liệu và cách xử lý |
| --- | --- |
| Văn bản | Gợi ý tên, loại, số hợp đồng, đối tác, mã số thuế, giá trị, tiền tệ, ngày ký, hiệu lực và hết hạn nếu có căn cứ. Phân biệt công ty đang đăng nhập với đối tác, tổng giá trị với khoản tạm ứng. |
| ERP | Xác định công ty, mã hồ sơ, tài khoản, nhân sự, đơn vị và người nhận theo PC01. Nội dung tệp không thay đổi người duyệt hoặc quyền. |
| Người lập | Kiểm tra ô có cảnh báo. Nếu thiếu, mờ hoặc mâu thuẫn, để trống hoặc giữ giá trị người lập đã nhập, đánh dấu **Cần kiểm tra**. Chỉ yêu cầu đủ trường theo bước khi lưu hoặc trình. |

Ví dụ hợp đồng ghi giá trị 120 triệu đồng và tạm ứng 30%. Gợi ý giá trị 120 triệu đồng kèm điều khoản nguồn. Nếu hiệu lực tính từ ngày ký mà ngày ký còn trống thì để trống ngày hiệu lực. Khi thay tệp, giữ phần Nam đã sửa, gỡ gợi ý cũ chưa chỉnh và không nhận kết quả trả muộn của tệp trước.

### Theo dõi tiến độ trên hồ sơ

[Mở bản mẫu tương tác HS-026](../../outputs/hop-dong-pc01-20261214/theo-doi-tien-do.html) · [Sáu ảnh minh họa 09–14](../../outputs/hop-dong-pc01-20261214/xem-bo-anh.html#h9) · [Xem tiến độ cạnh văn bản](../../outputs/hop-dong-pc01-20261214/11-tien-do-van-ban.png)

**Đề xuất giao diện, chưa triển khai.** Thanh ngang cũ chỉ cho biết giai đoạn. Ngay dưới tên hợp đồng, hiển thị người đang giữ việc, bản đang xử lý và điều kiện chuyển bước. Khi đọc văn bản, mở tiến trình dọc bên cạnh điều khoản. Khi cần xem chi tiết, chọn một mốc để xem người nhận, kết quả và thời điểm, vẫn giữ rõ mốc hiện tại. Trên điện thoại ưu tiên việc đang chờ và cho mở các mốc khác.

| Khi theo dõi | Thông tin cần thấy |
| --- | --- |
| Phân công Pháp chế | Khi lượt chung mở, hiển thị nhóm đang chờ. Khi đã giao hoặc kết luận, ghi đúng người thực hiện và thời điểm. |
| Thương thảo | Từng vòng, thay đổi trên bản nào, bên nào được chọn thẩm định lại và khi nào trở về người lập. |
| Duyệt đồng thời | Bốn vai trò cùng đợt và cùng bản. Ví dụ Trưởng phòng tự lập thì mở đợt ở mức **1/4** với nhãn tự duyệt, chờ Pháp chế, Kế toán trưởng và Trưởng phòng Kế toán. Chỉ đủ **4/4** mới ký nháy. Trưởng bộ phận chỉ duyệt nội bộ. |
| Sau ký nháy | Theo dõi nhận giấy, nhập bản quét và kết quả đối chiếu. Phân biệt chờ xác nhận lại, hoàn thành và đã hủy. |

### Phân công thẩm định pháp chế

Dùng [ma trận quyền theo tài khoản](ROLE-MANAGEMENT-CHECKLIST.md). Chọn từng ô trên vai trò, gán vai trò cho tài khoản nhân sự. Người thẩm định có thể thuộc bất kỳ phòng nào cùng công ty. [Phương án A và lượt nhận chung](../../.agents/rules/CONTRACT-MANAGEMENT-RULES.md#phân-công-thẩm-định-pháp-chế) cho phép cả hai người đủ điều kiện cùng xem, một người kết luận hoặc giao đích danh.

| Ví dụ | Quyền trên cùng tài khoản | Thao tác và kết quả |
| --- | --- | --- |
| A và B | Thẩm định pháp chế + Giao việc thẩm định | Cả hai cùng nhận thông báo. A đọc trước, B kết luận trước thì B là người thẩm định và tham gia duyệt cuối. A không còn việc chờ. |
| C | Chỉ Thẩm định pháp chế | Nếu A giao C trước khi B kết luận, C nhận việc và trực tiếp kết luận. A theo dõi và được giao lại khi đủ điều kiện. B không còn quyền quyết định trên lượt chung. |
| D | Chỉ Giao việc thẩm định | Không đủ điều kiện nhận lượt chung Pháp chế. |

**Kế toán.** Hai ô quyền tách biệt cho Kế toán trưởng kiểm tra và duyệt, sau đó Trưởng phòng Kế toán duyệt. Hai bước diễn ra theo thứ tự kể cả khi có nhiều người đủ quyền. Đề xuất áp dụng cách nhận chung trong từng cấp nếu có nhiều người cùng đủ điều kiện. Việc được giao rà soát hỗ trợ không mặc nhiên cho phép thay quyết định của cấp kia.

### Ký nháy và đối chiếu giấy với bản số

[Ảnh của Pháp chế và Kế toán](../../outputs/hop-dong-pc01-20261214/16-doi-chieu-ban-ky.png) · [Ảnh của Văn thư](../../outputs/hop-dong-pc01-20261214/17-van-thu-xac-nhan.png)

**Đã chốt.** [QR và đối chiếu bản ký](../../.agents/rules/CONTRACT-MANAGEMENT-RULES.md#đối-chiếu-bản-ký) là một phần của PC01. QR nhân sự ở ô ký nháy. QR hợp đồng ở dưới trái trên từng trang bản in, kể cả tất cả tệp đính kèm. Sau ký nháy, người lưu trữ nhận bản số ngay. Văn thư nhận giấy có chữ ký Tổng Giám đốc. Văn thư hoặc Kế toán nhập bản quét để AI đối chiếu với bản số đã ký nháy.

| Màn hình Văn thư | Kết quả |
| --- | --- |
| Xem đối chiếu | Hai bản cạnh nhau. Mỗi khác biệt nêu tệp, trang, điều khoản, nội dung bản số và bản quét. Chọn dòng để xem đúng vùng. Tách chữ ký và dấu mới khỏi thay đổi điều khoản. |
| Xác nhận lưu trữ | Chỉ hoàn thành sau khi đã nhận giấy, có bản quét đúng bộ, đã đối chiếu và Văn thư xác nhận. Thao tác nhập tệp của Kế toán không thay thế quyết định này. |
| Hợp đồng có thay đổi, cần kiểm tra | Văn thư đưa vào **Chờ xác nhận lại**, giữ tài liệu và báo cáo. Sau khi trao đổi ngoài ERP, Văn thư quyết định tiếp tục lưu hoặc hủy. |
| Hủy bộ hợp đồng | Giữ hồ sơ **Đã hủy** trong sổ cùng tệp và lịch sử. Nếu làm lại thì mở hồ sơ mới. Đề xuất ghi lý do và xác nhận lần hai để tránh bấm nhầm. |

**Thông báo để biết.** Khi AI phát hiện khác biệt, báo cho đúng ba người của bản đã duyệt gồm người kết luận Pháp chế và cả hai người duyệt Kế toán. Bấm chuông mở trực tiếp báo cáo chỉ đọc. Không có nút duyệt, trả sửa, xác nhận đã đọc hay hạn xử lý. Các bên trao đổi trực tiếp. Văn thư có thể lưu sau trao đổi dù còn khác biệt hoặc hủy và giữ nguyên hồ sơ cũ. Đề xuất lưu ghi chú của Văn thư cùng báo cáo khi chấp nhận sai khác.

**Giới hạn AI.** Chưa thấy khác biệt chỉ có nghĩa là chưa phát hiện trong các phần đọc được. Khi thiếu trang, mờ, sai phiên bản hoặc công cụ lỗi, đề xuất yêu cầu kiểm tra hay quét lại và khóa nút hoàn thành. Khi chỉ có lỗi nhận dạng, Văn thư xem hai trang gốc và ghi lại kết quả kiểm tra. AI không xác thực chữ ký hay quyết định hủy. Hủy hồ sơ ERP chỉ đổi trạng thái theo dõi nội bộ.

### Quyền đọc từng hợp đồng

**Đã chốt.** Người lập và người đã tham gia được xem trọn hồ sơ, kể cả các bản mới và bản lưu trữ. Quyền **Đọc toàn bộ hợp đồng** mở rộng phạm vi tới mọi hợp đồng của công ty. Tách quyền đọc khỏi quyền xử lý để bảo toàn lịch sử và tránh quản lý quyền theo từng bản. Nguyên tắc tách quyền thao tác và phạm vi hồ sơ có thể đối chiếu với [Oracle Enterprise Contracts](https://docs.oracle.com/en/cloud/saas/sales/oacts/control-access-to-contracts-using-access-groups.html). Phạm vi đọc xuyên suốt là quyết định của Sao Đỏ.

| Tình huống | Cách xử lý |
| --- | --- |
| Nhận chung hoặc giao đích danh | Người nhận chung được đọc trong lúc lượt chung mở. Nếu chỉ xem, khi lượt đóng họ cần căn cứ khác để tiếp tục đọc. Người giao, người được giao đích danh hoặc người thực sự kết luận là người tham gia. |
| Chỉ gửi bản mới cho Kế toán | Người đã thẩm định pháp chế vẫn đọc được bản mới. Chỉ Kế toán nhận việc thẩm định lại ở vòng này. |
| Giao lại cho người khác | Người đã tham gia vẫn đọc được hợp đồng. Người mới chịu trách nhiệm kết luận trên lượt đang mở. |
| Gửi lại Pháp chế và duyệt đồng thời | Đề xuất ưu tiên người kết luận gần nhất còn đủ điều kiện. Khi phải thay, giao thẩm định lại trước khi giao duyệt cuối. |

### Đối chiếu cách làm ĐNTT

| Tình huống | ĐNTT hiện hành | Hợp đồng PC01 |
| --- | --- | --- |
| Ai quyết định bước tiếp? | Kế toán quy định thứ tự các cấp trong mã nguồn. SOP cung cấp thông tin nghiệp vụ. Phiếu đề xuất đã hoàn tất là căn cứ tùy chọn. | Hợp đồng tự xử lý PC01, gồm cả đường quay lại và điều kiện chuyển sang ký. |
| Trình lần đầu | Người đề nghị xác nhận gửi, sau đó trưởng phòng, kế toán, kế toán trưởng, giám đốc tài chính và tổng giám đốc lần lượt duyệt. | Trưởng bộ phận nếu có → Trưởng phòng → Pháp chế → Kế toán trưởng → Trưởng phòng Kế toán → chốt mức 1. |
| Trả bổ sung | Cùng mã phiếu, tăng lần trình và quay lại trưởng phòng. | Trước chốt mức 1 trình lại từ đầu. Khi duyệt đồng thời bị trả, quay lại thương thảo để thẩm định lại. |
| Duyệt trước khi ký | Một quyết định cho mỗi cấp trong một lần trình. | Chờ cả bốn vai trò cùng một đợt và một bản, tính cả lượt Trưởng phòng được tự ghi nhận khi chính người này lập. |
| Kết quả | Tổng giám đốc duyệt xong thì có hạn thanh toán và bộ phiếu để in. Thực chi là nghiệp vụ tiếp theo. | Văn thư đối chiếu giấy với bản số sau ký nháy. Chỉ duyệt lưu mới hoàn thành. |

Đối chiếu [thứ tự và quyền ĐNTT](../../src/lib/payment-request.ts), [xử lý quyết định](../../src/actions/payment-request.ts), [phạm vi duyệt và liên kết phiếu đề xuất](../../src/lib/payment-request-access.ts) và [plan Kế toán](ACCOUNTING-REQUESTS-CHECKLIST.md#trang-đntt-và-các-bước-tiếp-theo). Đề xuất học cách gắn lượt xem với bản văn của SAP và cách phân biệt duyệt tuần tự với duyệt song song của Oracle. Thành phần từng đợt là lựa chọn nghiệp vụ của Sao Đỏ. [SAP Ariba – Multiple Task Rounds](https://help.sap.com/docs/strategic-sourcing/managing-projects-teams-documents-and-tasks/multiple-task-rounds-and-document-version-tracking-7cfa1de571ea1014a2c387b611fe45c4) · [Oracle – Contract Approval](https://docs.oracle.com/en/cloud/saas/sales/fascc/how-contract-approval-works.html)

### Tình huống để nghiệm thu

| Mã | Kết quả cần thấy trên hồ sơ |
| --- | --- |
| HĐ-01 | Dùng mẫu được phép xem hoặc tải Word/PDF, lưu nháp và trình. Người nhận đúng cấp mở đúng bản từ chuông. Hợp đồng hoạt động khi chưa có quyền Quy trình. Thử thêm [điền thông tin từ tệp](#đề-xuất-điền-thông-tin-khi-nhập-hợp-đồng) và nhập tay khi không đọc được. |
| HĐ-02 | Trưởng phòng đánh dấu Điều 5 của V1 và trả có lý do. Người lập sửa, trả lời và trình V2 cùng mã. Vẫn mở đúng đoạn V1 khi điều khoản đổi trang, kể cả vùng khoanh trên bản quét. |
| HĐ-03 | Qua các cấp nội bộ áp dụng, Pháp chế, Kế toán trưởng rồi Trưởng phòng Kế toán mới chốt mức 1. Thương thảo đổi hạn từ 15 lên 30 ngày. Thử chọn riêng từng bên và chọn cả hai. Chờ đủ kết quả mỗi vòng rồi về người lập. |
| HĐ-04 | Duyệt đồng thời bốn vai trò. Trưởng phòng tự lập bắt đầu ở 1/4. Nếu một người trả sửa ở 3/4, đóng đợt và về thương thảo. Không cộng phiếu cũ. Kiểm tra lại điều kiện tự duyệt ở đợt mới. Đủ 4/4 chuyển ký nháy đúng một lần. |
| HĐ-05 | Một lần xác nhận sinh ký nháy bằng QR nhân sự. Từng trang bản in có QR hợp đồng dưới trái. Bản số chuyển ngay cho người lưu trữ. Chỉ nhận tệp hoặc giấy chưa làm hồ sơ hoàn thành. |
| HĐ-06 | Trường hợp số hóa hợp đồng cũ được đề xuất riêng. Văn thư đối chiếu thông tin với bản quét, lưu nguồn và nơi giữ bản giấy. |
| HĐ-07 | A, B đủ hai quyền cùng nhận. A đọc trước, B kết luận thì chỉ B đại diện Pháp chế. Nếu A giao cho C trước, chỉ C được kết luận. C khác phòng cùng công ty vẫn được giao khi đủ quyền. Màn hình cũ của B không thể ghi tiếp. |
| HĐ-08 | Nhân viên bắt đầu thẩm định B ở V2 đọc được cả V1, V3 chỉ gửi Kế toán và toàn bộ B sau lưu trữ. Người này chỉ được quyết định khi được giao đúng lượt. |
| HĐ-09 | Tài khoản có quyền Đọc toàn bộ hợp đồng đọc được A và B cùng công ty mà không cần lượt xử lý. Quyền này không cho duyệt thay hoặc xem hồ sơ công ty khác. Khi gỡ quyền, tài khoản chỉ đọc được hồ sơ đã lập hoặc tham gia. |
| HĐ-10 | Từ văn bản, nhận biết ngay bản đang xử lý, người đang giữ việc và bước tiếp theo. Xem lại vòng cũ rồi quay về đúng điều khoản. Khi trả bổ sung, hiển thị người lập và lý do. Không cộng kết quả của đợt cũ vào đợt đang mở. |
| HĐ-11 | Đúng bốn trường hợp người lập. Tự duyệt đúng cấp khi trình, vẫn có nhật ký. Không tự duyệt vì trùng chức danh, mở nháp hoặc thiếu người phụ trách. Giải trình V1 trình lại từ đầu, giữ V1. Sửa và trình V2 bắt đầu lại trên V2. |
| HĐ-12 | Văn thư hoặc Kế toán nhập bản giấy đã quét. Hiện đúng trang sai số tiền, thêm điều khoản, thiếu phụ lục hoặc trang mờ. Thay bản quét thì kết quả cũ không đủ để duyệt. Chỉ Văn thư có quyền mới xác nhận lưu, yêu cầu kiểm tra lại hoặc hủy. |
| HĐ-13 | AI báo khác biệt thì ba người của Pháp chế và Kế toán nhận liên kết chỉ xem đúng báo cáo. Không thêm việc, không phải bấm xác nhận. Khi chờ xác nhận lại, Văn thư lưu hoặc hủy được dù chưa ai mở thông báo. Hồ sơ hủy vẫn tra cứu được, không tính hoàn thành. Làm lại dùng mã mới. |

### Các quyết định trước khi triển khai PC01

**Phạm vi bản thử đề xuất.** Làm trọn luồng hợp đồng mới từ khởi tạo đến khi Văn thư lưu hoặc hủy. Nhập kho hợp đồng cũ đã ký (HĐ-06) có thể làm sau. Việc nhập bản quét của hợp đồng mới vẫn thuộc bản thử. Nghiệp vụ đã chốt nằm ở [rule Hợp đồng](../../.agents/rules/CONTRACT-MANAGEMENT-RULES.md).

| Thời điểm cần quyết định | Tình huống | Phương án đề xuất |
| --- | --- | --- |
| Trước khi trình ở mốc 2 và lưu ở mốc 6 | Trường bắt buộc | Đối chiếu mẫu thực tế để xác định thông tin phải có khi trình và khi lưu trữ. Hỗ trợ điền từ tệp theo phạm vi dữ liệu đã duyệt. |
| Trước khi trình ở mốc 2 | Xác định cấp bộ phận và phòng | HCNS xác nhận loại đơn vị và người phụ trách trong phạm vi thử. Nếu khuyết người ở cấp bắt buộc, giữ nháp và báo rõ cấp cần bổ sung. |
| Trước khi thẩm định ở mốc 3 và 4 | Giao việc Kế toán và thẩm định lại cả hai bên | Nếu nhiều người cùng đủ quyền ở một cấp, gửi chung trong cấp đó. Nhân viên có thể hỗ trợ rà soát, quyền kết luận thuộc người đủ quyền của cấp đó. Khi chọn cả hai bên, mở song song Pháp chế và Kế toán. Trong nhánh Kế toán giữ thứ tự Kế toán trưởng → Trưởng phòng Kế toán. |
| Trước khi duyệt cuối ở mốc 4 | Một người kiêm nhiều vai trò cuối | Giữ bốn lượt theo vai trò. Bố trí người đủ quyền khác khi có kiêm nhiệm. Ví dụ Trưởng phòng Kế toán tự lập chỉ được tự ghi nhận phần Trưởng phòng của người lập. |
| Trước khi lưu ở mốc 6 | Tệp chính thức khi tra cứu | Mở bản quét đã ký làm tệp chính. Luôn giữ bản số đã ký nháy và báo cáo để đối chiếu, kể cả khi chấp nhận sai khác. |

**Phạm vi quy tắc chung.** PC01 đã xác nhận tự duyệt khi chính người lập phụ trách cấp duyệt kế tiếp lúc trình, và tự ghi nhận riêng phần Trưởng phòng khi Trưởng phòng tự lập ở đợt cuối. Với tính năng mới khác, cần hỏi người phụ trách ngay khi bắt đầu thiết kế. [Quy ước phân quyền hiện tại](../../.agents/rules/ROLE-MANAGEMENT-RULES.md#L13) tách gửi và xử lý. Đề xuất ngoại lệ ở mục 2 [Backend](../../.agents/rules/BACKEND-RULES.md) và dẫn chiếu từ quy ước phân quyền đang chờ duyệt theo [AGENTS.md](../../AGENTS.md). Giữ nguyên các tính năng đang chạy. Việc áp dụng cho bước duyệt cuối là quyết định riêng của PC01.

**Phạm vi AI đề xuất.** Thử điền hồ sơ ở mốc 2 và đối chiếu bản ký ở mốc 6. Trước khi dùng tài liệu thật, xác định nội dung được xử lý tại ERP và phần được phép đưa vào AI sau ẩn danh. Thử trước với dữ liệu giả. Tóm tắt thay đổi giữa các bản thương thảo và bộ hướng dẫn riêng theo loại hợp đồng có thể làm sau.

## B. Thiết kế kỹ thuật

### Thiết kế DB cần giữ

**Đã triển khai tầng dữ liệu.** Năm bảng thuộc nhóm `hop_dong`. Dùng lại công ty, phòng, nhân sự, tài khoản, phân quyền, nhật ký và chuông chung. Hợp đồng tự lưu trạng thái và từng lượt xử lý. Mọi thao tác trên PC01 dùng quyền và dữ liệu Hợp đồng, kể cả khi đi từ chuông hay hộp việc.

[**Từ điển dữ liệu PC01 theo từng cột**](../THIET-KE-HOP-DONG.md) · [Sơ đồ liên kết và khóa ghép](../THIET-KE-HOP-DONG.md#quan-hệ-giữa-các-bảng) · [Bản tra cứu HTML cục bộ](../../outputs/hop-dong-pc01-20261214/thiet-ke-db-pc01.html) · [PDF cục bộ](../../outputs/hop-dong-pc01-20261214/thiet-ke-db-pc01.pdf)

[Sơ đồ tuần tự HS-026](../THIET-KE-HOP-DONG.md#so-do-tuan-tu) minh họa ERP đọc, thêm và cập nhật từng bảng từ lúc lưu nháp tới khi Văn thư quyết định. [Bản xem theo từng bước](../../outputs/hop-dong-pc01-20261214/so-do-tuan-tu-pc01.html) · [PDF ba trang](../../outputs/hop-dong-pc01-20261214/so-do-tuan-tu-pc01.pdf)

| Bảng PC01 | Trường dữ liệu | Phạm vi |
| --- | ---: | --- |
| [`hop_dong`](../THIET-KE-HOP-DONG.md#ho-so) | 28 | Hồ sơ hợp đồng |
| [`tep_hop_dong`](../THIET-KE-HOP-DONG.md#tep) | 14 | Tệp hợp đồng |
| [`phien_ban_hop_dong`](../THIET-KE-HOP-DONG.md#phien-ban) | 11 | Phiên bản văn bản |
| [`luot_xu_ly_hop_dong`](../THIET-KE-HOP-DONG.md#luot-xu-ly) | 20 | Lượt xử lý và phân công |
| [`y_kien_hop_dong`](../THIET-KE-HOP-DONG.md#y-kien) | 16 | Ý kiến và đánh dấu |

Bản thiết kế chi tiết ghi kiểu PostgreSQL, khả năng để trống, khóa, dữ liệu mặc định, liên kết, ràng buộc và ví dụ nghiệp vụ. Đã tạo trong [Prisma](../../prisma/schema.prisma#L1655) và [migration PC01](../../prisma/migrations/20261217180000_hop_dong_pc01/migration.sql).

### Ví dụ liên kết người tham gia với hợp đồng

Trong cùng công ty, hợp đồng `101` do tài khoản `15` của nhân sự `7` lập. Cặp này nằm trên dòng `hop_dong` từ khi tạo nháp. Ví dụ cùng một bước Pháp chế trong `luot_xu_ly_hop_dong` khi A và B cùng được nhận, A chỉ xem còn B kết luận.

| Lượt | Hợp đồng | Tài khoản | Nhân sự | Lúc gửi chung | Khi B kết luận trước |
| --- | --- | --- | --- | --- | --- |
| 502 | 101 | 35 | 18 | A được xem và xử lý | Đóng lượt chung. Hết quyền tạm nếu A không có căn cứ đọc khác. |
| 503 | 101 | 42 | 26 | B được xem và xử lý | B là người thẩm định, được đọc các giai đoạn sau. |

Nếu A giao cho C trước khi B kết luận, đóng nhóm và mở lượt đích danh cho C. A được ghi nhận đã giao, C là người nhận việc. Chỉ C được kết luận. Lưu người tham gia theo lượt, loại trùng khi liệt kê. Người có quyền đọc toàn công ty không cần một lượt giả.

### Cấu hình AI riêng cho Hợp đồng

**Đề xuất, chưa có trong cài đặt.** [Quản trị AI → Theo tác vụ](../../src/components/ai/AiGovernance.tsx#L37) đang có [ba tác vụ chung](../../src/lib/validations/ai-governance.ts#L4). Thêm nhóm Hợp đồng theo công ty, dùng quyền quản lý kết nối hiện có. Chỉ gọi từ đúng màn hình nghiệp vụ và kiểm tra lại quyền hồ sơ. Quản lý kết nối không cấp quyền mở hợp đồng. Không đổi tác vụ soạn nháp mà [ĐNTT đang dùng](../../src/lib/payment-invoice-extraction.ts#L62).

| Tác vụ dự kiến | Khi nào chạy | Kết quả giới hạn theo tác vụ |
| --- | --- | --- |
| Đọc thông tin hợp đồng (`CONTRACT_EXTRACT`) | Khi nhập tệp được phép xử lý hoặc khi người lập chọn đọc lại | Gợi ý từng trường, trích đoạn nguồn, trang hoặc điều khoản và cảnh báo. Lỗi thì giữ form để nhập tay. |
| Đối chiếu bản ký (`CONTRACT_COMPARE`) | Khi Văn thư hoặc Kế toán được giao nhập bản quét | Báo cáo theo đúng cặp bản ký nháy và bản quét. Thiếu dữ liệu, lỗi hoặc thay tệp thì chưa có kết quả hợp lệ để duyệt lưu. |

- **Cách cấu hình.** Cho phép chọn rõ kết nối và model cho từng tác vụ, có thể dùng chung một kết nối được phép. Đề xuất ô hướng dẫn bổ sung, thử với mẫu giả rồi lưu theo phiên bản và ghi nhật ký. Ví dụ “Chỉ lấy giá trị toàn hợp đồng, phân biệt số tiền trước và sau thuế, bỏ trống nếu chưa xác định được”. Các trường cho phép, điều kiện bắt buộc, kiểm tra nguồn và quyền quyết định do ERP kiểm soát. Hướng dẫn không thay đổi các giới hạn này.
- **Giới hạn dữ liệu.** Theo [cẩm nang Sao Đỏ](../strategy/BOI-CANH-HIEN-TAI-VA-DINH-HUONG-SO-HOA.md#L132) và [rule AI](../../.agents/rules/AI-ASSISTANT-RULES.md#quyền-dữ-liệu-và-vận-hành), quyền đọc trong ERP không đủ để gửi dữ liệu cho AI. [Đường gọi hiện tại](../../src/lib/ai-model-call.ts#L115) ra dịch vụ bên ngoài. Xử lý định danh như tên và mã số thuế tại ERP bằng quy tắc, chỉ dùng AI với phần được phép và đã ẩn danh đầy đủ. Không gửi nguyên hợp đồng, ảnh trang, chữ ký hay QR thật ra ngoài. Nếu không bảo đảm phạm vi dữ liệu hoặc kết nối lỗi thì không tự chuyển sang kết nối chung. Cần đánh giá riêng phương án nhận dạng chữ trên bản quét trong nội bộ.
- **Kiểm tra kết quả.** Dùng lại cách [giữ ô người lập đã sửa](../../src/components/accounting/PaymentRequestEditor.tsx#L125), [đọc DOCX theo đoạn](../../src/lib/ai-attachment-parser.ts#L70) và [đọc PDF theo trang](../../src/lib/ai-pdf-worker.cjs#L24). Chỉ gắn số trang Word khi đối chiếu được với PDF tương ứng. Xem nội dung tệp là dữ liệu. [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) hỗ trợ ràng buộc cấu trúc, kết quả vẫn có thể sai. Kiểm tra số tiền, ngày, nguồn trích dẫn, quyền và phiên bản tệp ở máy chủ. Không cho tác vụ tự lưu, trình hoặc duyệt.
- **Phạm vi kỹ thuật.** Tận dụng [cấu hình tác vụ, nhật ký](../../prisma/schema.prisma#L254) và kho khóa của Quản trị AI. Cần mở rộng danh mục tác vụ nghiệp vụ, [ràng buộc mã tác vụ](../../prisma/migrations/20261117120000_quan_tri_su_dung_ai/migration.sql#L81) bằng migration mới và nơi lưu hướng dẫn riêng nếu cho chỉnh trên giao diện. Tách khỏi lựa chọn tác vụ trong chat. Giữ năm bảng PC01.

### Xử lý và phân quyền dự kiến

- **Tiến độ.** Đối chiếu trạng thái hồ sơ với phiên bản và các lượt theo bước, đợt, người nhận. Chỉ đếm kết quả của đúng nhóm đang xét. Không cần bảng tiến độ hoặc tỷ lệ hoàn thành ước tính vì số vòng thương thảo thay đổi. Tận dụng cách hiển thị [tiến trình dọc của ĐNTT](../../src/components/accounting/PaymentRequestLayout.tsx) và [lịch sử theo lượt của Quy trình](../../src/components/workflows/WorkflowRecordProgress.tsx). [SAP Fiori Timeline](https://www.sap.com/design-system/fiori-design-web/v1-84/ui-elements/timeline) gợi ý đặt lịch sử cạnh nội dung khi cần xem song song. Việc nhóm theo vòng và giữ riêng mốc đang xử lý là đề xuất cho PC01. Tính trạng thái bằng quy tắc từ lượt thực tế. AI so sánh văn bản sau bản thử có thể hỗ trợ giải thích thay đổi, không xác định kết quả duyệt.

- **Cơ cấu và tự duyệt.** Dùng [phòng công tác, cây đơn vị và người phụ trách](../../prisma/schema.prisma#L317) trong công ty. Cây hiện chưa có nhãn loại phòng/bộ phận đáng tin cậy. Không dựa vào tên chức danh, độ sâu hoặc trường nguồn nhập. [Công việc](../../src/lib/employee-manager-resolution.ts#L67) tìm quản lý khác mình nên không dùng trực tiếp cho PC01. [HR ghi nhận 6 đơn vị khuyết người phụ trách](HR-CHECKLIST.md#L96) tại lần rà 16/12. Đề xuất phân biệt rõ đơn vị không có cấp bộ phận với đơn vị bắt buộc nhưng khuyết người. Khi trình, xác định đúng nhân sự phụ trách, quyền và phạm vi. Nếu trùng người lập thì ghi nhận tự duyệt đúng lượt cùng người, lý do, thời gian, bản và đợt trong giao dịch trình. Không tạo sự kiện ký nháy thay người lập.
- **Bản văn và đợt xử lý.** Tách số bản, đợt xử lý và số kiểm soát ghi đồng thời. Giải trình giữ V1, mở đợt mới từ cấp nội bộ đầu tiên. Chỉ khi trình nội dung thay đổi mới tạo V2. Giữ bản chốt mức 1 làm mốc qua các vòng thương thảo.
- **Phân công.** Lấy [quyền tài khoản](../../src/lib/rbac-server.ts#L23) trong cùng công ty. Lượt đầu Pháp chế lấy tất cả tài khoản hoạt động, có nhân sự đang làm việc, đồng thời có hai quyền. Người được giao đích danh chỉ cần quyền chuyên môn. Thiếu người nhận thì giữ bước trước và báo rõ. Mỗi người nhận chung có một dòng ứng viên. Khóa hợp đồng rồi các dòng cùng bước, vai trò, bản và đợt theo thứ tự cố định. Giao hoặc kết luận hợp lệ đầu tiên đóng nhóm, các yêu cầu đến sau xem kết quả đã ghi. Chuyển giao có lý do, giao đích danh tạo lượt mới. Xem [ràng buộc lượt](../THIET-KE-HOP-DONG.md#luot-xu-ly). Phân biệt một người kết luận cho nhóm với nhiều vai trò phải cùng duyệt như [các chế độ Microsoft Power Automate](https://learn.microsoft.com/en-us/power-automate/all-assigned-must-approve).

- **Cách nối dữ liệu.** `luot_xu_ly_hop_dong.hop_dong_id` tham chiếu `hop_dong.id`, `tai_khoan_nhan_id` tham chiếu `tai_khoan.id` và `nhan_su_nhan_id` tham chiếu `nhan_su.id`. Mỗi khóa ngoại đi kèm `company_id`. Ghi nhân sự sở hữu tài khoản ở thời điểm giao hoặc lập, kiểm tra khớp lúc ghi và không cập nhật lại lịch sử khi tài khoản đổi chủ. Một nhân sự có thể có [nhiều tài khoản](../../prisma/schema.prisma#L405) và [chủ tài khoản có thể thay đổi](../../src/actions/account.ts#L154). Cách này tuân theo [nguyên tắc tách quyền theo tài khoản](../../.agents/rules/ROLE-MANAGEMENT-RULES.md) và tham khảo [lượt duyệt ĐNTT](../../prisma/schema.prisma#L169).
- **Điều kiện đọc sổ và chi tiết.** Trong công ty của phiên, cho đọc khi có quyền đọc toàn bộ, đúng cặp người lập, từng thực sự tham gia (nhận đích danh, giao hoặc kết luận), hoặc đang có lượt nhận chung còn mở và đủ điều kiện. Đóng nhóm hoặc mất quyền kết thúc căn cứ đọc tạm. Không coi mọi dòng ứng viên là người đã tham gia. Khi đã tham gia, quyền đọc xuyên suốt không phụ thuộc trạng thái hợp đồng, phiên bản hay đợt. Tra cứu theo `(company_id, tai_khoan_nhan_id, nhan_su_nhan_id, hop_dong_id)`.
- **Phạm vi áp dụng.** Dùng cùng điều kiện đọc cho danh sách, số đếm, tìm kiếm, chi tiết, ý kiến, tệp, chuông và AI. Mỗi yêu cầu mở tệp kiểm tra tệp thuộc đúng hợp đồng và công ty, kể cả từ liên kết cũ. Tham khảo [phạm vi ĐNTT](../../src/lib/payment-request-access.ts#L38), [kiểm tra tệp theo hồ sơ](../../src/app/api/accounting/requests/[id]/attachments/[fileId]/route.ts#L15) và [OWASP về kiểm tra từng yêu cầu](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html#validate-the-permissions-on-every-request). Quyền thực hiện từng hành động vẫn theo đúng lượt đang mở, quyền chức năng và bản cần xử lý.
- **Quyết định.** Kiểm tra quyền, đúng người, trạng thái, phiên bản và đợt dưới khóa. Các cấp Kế toán có mã bước và quyền độc lập. Nhóm duyệt cuối có bốn lượt. Nếu Trưởng phòng tự lập, ghi một lượt tự duyệt mới đúng bản và đợt ngay khi mở đợt. Ba vai trò chuyên môn vẫn phải quyết định. Chỉ chuyển một lần khi đủ 4/4 trên cùng bản, cùng đợt. Một yêu cầu sửa hợp lệ đóng các lượt chờ và trả về thương thảo. Khi quyết định, ghi trạng thái, nhật ký và thông báo trong cùng giao dịch. Dùng mã yêu cầu chống gửi lặp.
- **Chuông.** Báo đúng cấp đang chờ, bỏ qua thông báo cho lượt đã tự duyệt. Lượt chung báo tất cả người nhận đủ điều kiện như [ĐNTT](../../src/lib/payment-request-notification.ts#L21). Khi có kết quả, kết thúc việc chờ của những người còn lại. Nếu giao tiếp, chỉ người được giao nhận việc. Báo người lập khi trả sửa, chốt mức 1, kết thúc thẩm định lại hoặc đủ duyệt ký. Báo các vai trò cần duyệt khi vào đợt chung. Sau ký nháy báo người lưu trữ. Báo Văn thư khi có kết quả đối chiếu hoặc lỗi. Nếu phát hiện khác biệt, ngay khi báo cáo được lưu, lấy ba người từ các lượt Pháp chế và Kế toán của đúng đợt duyệt cuối. Gửi thông báo thông tin, không tạo lượt xử lý hoặc đếm trong việc cần làm. Loại trùng theo báo cáo và tài khoản. Không gửi lại khi Văn thư bấm chờ xác nhận. Không gửi cả phòng hoặc người chỉ có tên ở nhóm ứng viên. Mở đúng hồ sơ, kiểm tra lại quyền tại lúc bấm, chống trùng theo sự kiện và tài khoản. [Chuông chung](../../.agents/rules/PROFILE-DASHBOARD-RULES.md#thông-báo-theo-tài-khoản-cho-mọi-phân-hệ)
- **Tệp và ý kiến.** Sao chép mẫu được phép xem hoặc nhận tệp tải lên, giữ nguồn trong kho riêng. Kiểm tra quyền hồ sơ khi mở, tải xuống hay bình luận. Đề xuất giới hạn chia sẻ trong phạm vi người được phép đọc hồ sơ. Chờ ERP nhận bản lưu và PDF trước khi trình, lỗi chuyển đổi giữ nháp. Giữ nguyên tệp đã chốt. Nếu không xác định được vùng tương ứng trên V2, hiển thị đoạn gốc để đối chiếu. [Lưu phiên Word](../../src/app/api/office/library/callback/route.ts) · [W3C – Text Quote Selector](https://www.w3.org/TR/annotation-model/#text-quote-selector)
- **QR.** Dùng lại [QR nhân sự của ĐNTT](../../src/lib/payment-request-word.ts#L75) và [cách tạo PDF riêng của Quy trình](../../src/lib/workflow-attachment-print.ts#L55). Gắn người, bản và thời gian với sự kiện ký nháy. Đề xuất QR hợp đồng mở đúng hồ sơ, bản, tệp và trang theo quyền. Không đưa nội dung nhạy cảm vào mã. Chừa chân trang dưới trái, giữ bản gốc và bản in đã phát hành. Cần xử lý riêng PDF ký số, biểu mẫu, chú thích, trang xoay và giới hạn dung lượng. Bộ in hiện có chặn một số loại PDF. Không ghi đè hoặc tự bỏ trang.
- **AI đối chiếu.** Tận dụng [đọc chữ và ảnh từng trang](../../src/lib/ai-pdf-worker.cjs#L36) và [cách kiểm tra dữ liệu trích xuất trên chứng từ](../../src/lib/payment-invoice-extraction.ts#L37). Cần bổ sung ghép trang, rà trang thiếu/thừa, so số tiền, ngày và điều khoản, chỉ vị trí khác biệt, phân loại phần chưa đọc được và hiển thị hai bản. Kiểm tra quyền PC01 và [phạm vi dữ liệu được phép gửi cho AI](../../.agents/rules/AI-ASSISTANT-RULES.md#quyền-dữ-liệu-và-vận-hành). Chạy ngoài giao dịch. Lưu báo cáo riêng theo đúng tệp ký nháy và bản quét. Dùng mã băm để nhận diện tệp, không so hai mã băm để kết luận bản quét khớp nội dung. Khi duyệt, kiểm tra lại cặp tệp và báo cáo hiện hành. Thay tệp phải đối chiếu lại. [Microsoft Document Intelligence](https://learn.microsoft.com/en-us/azure/ai-services/document-intelligence/concept/accuracy-confidence?view=doc-intel-4.0.0) khuyến nghị người kiểm tra kết quả nhận dạng. Quyết định cuối của Văn thư là yêu cầu PC01.
- **Kết thúc.** Lưu báo cáo, tệp và lịch sử cả khi chờ xác nhận lại hoặc hủy. Chỉ ghi thời điểm hoàn thành và tệp chính thức sau khi Văn thư duyệt lưu. Văn thư vẫn là người giữ việc khi chờ xác nhận lại. Đề xuất ghi sự kiện chờ vào nhật ký và mở lượt xác nhận lại cho chính Văn thư. Không sinh lượt mới cho người xem. Khi tiếp tục lưu phải giữ cả bằng chứng có khác biệt. Hủy đóng lượt đang chờ của hồ sơ, ghi người, thời điểm và lý do. Không xóa dữ liệu hoặc mở lại mã cũ.
- **Toàn vẹn.** Dùng khóa ghép kiểm tra cùng công ty, hợp đồng và phiên bản khi liên kết lượt với ý kiến. Cho phép nối phản hồi khác phiên bản trong cùng hợp đồng. Chặn xóa dây chuyền lịch sử. Mã nội bộ dùng sequence, số bản và số đợt tăng dưới khóa hồ sơ. Khi triển khai, thử migration trên bản sao, kiểm tra cả thông báo cũ và phục hồi đồng bộ DB với kho tệp.

### Thứ tự triển khai đề xuất

Các mốc dưới đây nhóm [tình huống nghiệm thu](#tình-huống-để-nghiệm-thu) theo thứ tự có thể bàn giao để dùng thử. Các quyết định còn mở được nêu [theo từng mốc](#các-quyết-định-trước-khi-triển-khai-pc01). Kiểm tra quyền, tệp, tiến độ, lịch sử và chuông ngay khi có thao tác tương ứng.

| Mốc | Kết quả có thể kiểm tra | Ca nghiệm thu |
| --- | --- | --- |
| 1. Dữ liệu, quyền và sổ hợp đồng | Đã tạo năm bảng và thử khôi phục. Lập và sửa thông tin nháp, xem sổ và chi tiết theo công ty, tài khoản, nhân sự và quyền đọc. | HĐ-08, HĐ-09 |
| 2. Soạn thảo và duyệt nội bộ | Nam lập từ mẫu hoặc tệp Word/PDF, kiểm tra thông tin điền sẵn, trình V1. Cấp quản lý đánh dấu, trả bổ sung. Nam giải trình trên V1 hoặc sửa và trình V2. Thử đủ bốn trường hợp người lập. | HĐ-01, HĐ-02, HĐ-10, HĐ-11 |
| 3. Thẩm định và chốt mức 1 | Pháp chế nhận chung, giao hoặc tự kết luận. Hai cấp Kế toán xử lý lần lượt. Chốt đúng bản khi đủ kết quả. | HĐ-03, HĐ-07 |
| 4. Thương thảo và duyệt đồng thời | Thử các vòng thẩm định lại, trả sửa khi đã có 3/4 phiếu và duyệt đủ 4/4 trong đợt mới. | HĐ-03, HĐ-04, HĐ-10 |
| 5. Ký nháy và bàn giao | Kiểm tra QR nhân sự, QR hợp đồng trên mọi trang và phụ lục. Văn thư nhận ngay bản số, theo dõi bản giấy trình Tổng Giám đốc. | HĐ-05 |
| 6. Đối chiếu và lưu trữ | Đối chiếu bản quét với bản đã ký nháy. Thử sai khác, trang mờ, thay tệp, thông báo chỉ xem, chờ xác nhận lại, lưu hoặc hủy. Kiểm tra tra cứu sau khi kết thúc. | HĐ-05, HĐ-08, HĐ-12, HĐ-13 |

**Đề xuất dùng thử lần đầu sau mốc 2.** Dùng cùng hồ sơ để kiểm tra đúng người nhận, đúng bản và đúng đoạn bị trả trước khi mở rộng tới Pháp chế và Kế toán. Có thể thử sớm khả năng đọc bản quét trên tài liệu mẫu được phép sử dụng để đánh giá độ chính xác trước mốc 6.

### Tiến độ và kiểm chứng

- [x] Lập [lộ trình riêng](../LO-TRINH-HOP-DONG-PC01.md) theo từng giai đoạn và năm lần dùng thử. Được giao triển khai giai đoạn 1. Sao lưu DB local, khôi phục thử trên DB riêng đủ 68 migration trước PC01.
- [x] Áp dụng migration PC01 trên bản sao, từ đầu qua 69 migration và trên DB local. Prisma diff rỗng. Kiểm tra 5 bảng, 89 cột, 35 FK, 16 CHECK và 7 trigger. Đối chiếu 49 bảng cũ giữ dữ liệu ngoài 8 dòng danh mục quyền mới. Không thêm grant hoặc hồ sơ mẫu vào DB local. Sao lưu cục bộ tại `outputs/pc01-stage1/`.
- [x] [Phạm vi đọc](../../src/lib/contract-access.ts) và [truy vấn sổ, chi tiết](../../src/lib/contract-queries.ts) dùng đúng cặp tài khoản và nhân sự. [Lưu nháp](../../src/actions/contract.ts) kiểm tra quyền trong giao dịch, chống tạo lặp, kiểm soát lần sửa và ghi nhật ký. Mã HD lấy theo ID do sequence cấp.
- [x] Kiểm thử trên DB riêng đạt 14 ca gồm [nháp và lọc](../../tests/integration/contracts-draft.test.cjs), [phạm vi và ràng buộc](../../tests/integration/contracts-scope.test.cjs), [vai trò](../../tests/integration/contracts-roles.test.cjs). Các lượt, phiên bản và hồ sơ đã lưu do ca thử dựng trực tiếp để xét quyền. Đạt thêm 11 kiểm thử đơn vị về quyền và 2 kiểm thử namespace. TypeScript và ESLint phần thay đổi đạt.
- [x] Chrome trên bản sao kiểm tra 8 ô Hợp đồng tại /roles, tạo, sửa, tìm kiếm, giữ bộ lọc, menu và truy cập URL khi mất quyền. Thử 320, 390, 768 và 1280 px. Người lập còn tra cứu sau khi gỡ quyền lập. [Sổ hợp đồng](../../outputs/pc01-stage1/register-1280.png) · [Chi tiết](../../outputs/pc01-stage1/record-390.png)

- [x] Đối chiếu sơ đồ và bảy màn hình minh họa với mô hình ĐNTT. Tách thiết kế PC01 thành plan Hợp đồng độc lập.
- [x] Cập nhật sơ đồ dọc 15, phân biệt trả về từ đầu với trả về thương thảo. Kiểm tra bản vẽ bốn vai trò, nhánh thông báo xem báo cáo và hai kết quả sau chờ xác nhận lại trên PNG và PDF.
- [x] Chốt phương án A cho Pháp chế. Giữ năm bảng, quyền đọc theo lịch sử tham gia trên toàn bộ hợp đồng và quyền Đọc toàn bộ hợp đồng trong công ty.
- [x] Ghi nhận cấp bộ phận, tự duyệt đúng cấp khi trình, Pháp chế nhận chung, Kế toán hai cấp, trình lại và ngoại lệ khi duyệt đồng thời. Đối chiếu cơ cấu HR và quy tắc gửi, duyệt hiện hành.
- [x] Đối chiếu mô hình nhân sự, tài khoản và lượt duyệt ĐNTT. Đề xuất lưu cặp tài khoản và nhân sự tại thời điểm giao, giữ từng lượt khi chuyển người.
- [x] Lập từ điển trường cho năm bảng và đối chiếu khóa liên kết, quy trình tạo tệp, chốt phiên bản, chuyển giao và phản hồi xuyên phiên bản.
- [x] Minh họa năm bảng qua ba sơ đồ tuần tự của HS-026. Ghi tên và vai trò theo từng bước, với Nam (nhân viên Phòng Hành chính) là người lập kiêm người thương thảo trong ví dụ. Phân biệt trình lại nguyên nội dung với tạo phiên bản, lượt duyệt với thông báo chỉ xem. Đã kiểm tra 46 thông điệp, vị trí nhãn, liên kết hai chiều với từ điển 89 trường, bản xem ở 320–1500 px và PDF ba trang.
- [x] Đồng bộ từ điển dữ liệu, HTML và PDF theo bốn vai trò, nhận chung, QR và đối chiếu. Đã so đủ 89 cột trên năm bảng, 35 khóa ngoại, 31 cột cho phép trống, kiểm tra tìm, lọc, điều hướng ở 340–1440 px và bản in năm trang. Chưa có khóa ngoại cho cặp tệp đầu vào báo cáo. Cần kiểm tra lại ID và mã băm trên đúng hồ sơ khi ghi.
- [x] Chốt bốn vai trò duyệt đồng thời, tự ghi nhận phần Trưởng phòng tự lập, hai QR, đối chiếu bản quét và thông báo chỉ xem. Chốt Văn thư quyết định sau khi trao đổi trực tiếp, hủy giữ hồ sơ và làm lại bằng hồ sơ mới.
- [x] Đối chiếu thanh ngang trong ảnh thương thảo và duyệt với tiến trình ĐNTT, lịch sử Quy trình và cách đặt lịch sử bên cạnh văn bản.
- [x] Đã kiểm tra 17 ảnh, 76 liên kết trong bộ ảnh cục bộ. Bản mẫu tiến độ thể hiện 3/4 và 4/4, có lịch sử từng lượt và trở lại vị trí văn bản. Thử ở 320–1500 px. Mẫu đối chiếu hiển thị hai thay đổi cho ba vai trò chỉ xem. Thử Văn thư chuyển chờ xác nhận lại rồi lưu hoặc hủy. Dữ liệu và kết quả AI mô phỏng, chưa kiểm tra mô hình hoặc phân quyền thật.
- [x] Đối chiếu rule PC01 với plan và Prisma. Xếp các ca nghiệm thu hợp đồng mới vào sáu mốc đề xuất, tách HĐ-06 nhập hợp đồng cũ. Đã thực hiện mốc 1. Các mốc 2–6 chưa triển khai.
- [ ] Xác nhận [phạm vi bản thử và các ngoại lệ](#các-quyết-định-trước-khi-triển-khai-pc01) theo từng mốc. Đối chiếu mẫu thực tế và các trường bắt buộc trước khi trình V1. Xác nhận cấp phòng và bộ phận với HCNS.
- [x] Rà soát cách ĐNTT điền biểu mẫu, giới hạn đọc tệp và cấu hình AI hiện có. Đề xuất [hai tác vụ riêng cho PC01](#cấu-hình-ai-riêng-cho-hợp-đồng). Chưa thay đổi cấu hình hoặc gọi AI trên hợp đồng.
- [ ] HĐ-01. Thử nhầm bên A/B, giá trị và tạm ứng, ngày để trống, hai nguồn mâu thuẫn, đổi tệp khi đang đọc và ô đã sửa. Kiểm tra chặn gửi dữ liệu chưa ẩn danh, tác vụ thiếu kết nối, tệp có chỉ dẫn giả và trường hợp nhập tay.
- [ ] HĐ-01, HĐ-02. Thử mẫu, Word, PDF, bản scan, lỗi lưu, gửi lặp và trả sửa V1 → V2. Thử đổi trang, mất quyền, liên kết cũ và truy cập chéo công ty.
- [ ] HĐ-03, HĐ-04. Thử đủ ba phương án thẩm định lại, nhiều vòng và trường hợp không thay đổi. Kiểm tra đúng người, đúng bản, quyết định đồng thời, trả sửa khi bên kia đang mở và thiếu người nhận bước sau.
- [ ] HĐ-05. Thử ký nháy, in, chuyển bản số, duyệt lưu trữ và tra cứu đúng hồ sơ hoàn thành.
- [ ] HĐ-06. Thử nhập hợp đồng cũ, kiểm tra quyền và khôi phục dữ liệu nếu triển khai số hóa hồ sơ cũ.
- [ ] HĐ-07. Thử một người và nhiều người cùng nhận, gửi kết luận đồng thời, giao đích danh cạnh tranh với kết luận, mất quyền giữa lượt và bấm từ tab cũ. Kiểm tra thông báo, quyền đọc tạm và kết luận duy nhất.
- [ ] HĐ-08. Kiểm tra các bản trước, trong và sau lượt tham gia, cả sau lưu trữ. Thử hai tài khoản cùng nhân sự, đổi chủ tài khoản, đổi tên đăng nhập và khóa phiên.
- [ ] HĐ-09. Thử cấp và gỡ quyền đọc toàn bộ, kiểm tra phạm vi công ty, các thao tác duyệt, tệp, danh sách, số đếm, tìm kiếm, chuông và AI.
- [ ] HĐ-10. Khi triển khai, thử tiến độ với dữ liệu thật, nhiều vòng, chuyển người, trả bổ sung, trình lại cùng bản và hai nhánh sau ký nháy. Kiểm tra quyền đọc, vị trí văn bản và cập nhật khi người khác vừa quyết định.
- [ ] HĐ-11. Thử phòng có và không có bộ phận, người lập phụ trách từng cấp, trùng chức danh khác đơn vị, thiếu người phụ trách, trùng nhân sự khác tài khoản và gửi lặp. Kiểm tra trình lại giữ bản hoặc đổi bản.
- [ ] HĐ-12, HĐ-13. Thử QR trên hợp đồng và tất cả phụ lục. Đối chiếu bản quét thật gồm trang xoay, thiếu, mờ, khác số tiền, thay tệp khi đang đọc và AI lỗi. Thử gửi thông báo đúng ba vai trò khi AI phát hiện thay đổi, mở báo cáo chỉ xem, không đợi phản hồi. Thử lưu khi có khác biệt, hủy, quyền người nhập, đọc sau hủy và lập mã mới.
