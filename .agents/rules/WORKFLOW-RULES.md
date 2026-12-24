# QUY TẮC QUY TRÌNH VÀ DUYỆT CÔNG VIỆC

Áp dụng cho hồ sơ theo phiên bản sơ đồ và mẫu tuần tự cũ. Phạm vi đã triển khai và các biểu mẫu còn trong kế hoạch nằm tại [Plan workflow](../../docs/plans/WORKFLOW-CHECKLIST.md). Schema và luồng chi tiết nằm tại [Thiết kế quy trình](../../docs/THIET-KE-QUY-TRINH.md).

## Trình bày trực quan

Áp dụng cho từng mẫu quy trình được đề xuất, phần đặc tả và thiết kế giao diện hồ sơ. Ghi rõ trạng thái duyệt thiết kế ngay cạnh sơ đồ. Quản trị hệ thống thiết kế mẫu. Nhân viên gọi mẫu đã phát hành và xử lý bước được giao. Phạm vi đã thử kỹ thuật và tình trạng nghiệm thu ghi ở plan.

| Người đọc cần biết | Cách trình bày bắt buộc |
| --- | --- |
| Hồ sơ bắt đầu ở đâu, qua tay ai và kết thúc thế nào? | Trình thiết kế mẫu, khung tạo hồ sơ và trang xử lý dùng cùng sơ đồ khối dọc. Đặt Bắt đầu ở trên, đường chính đi xuống, nhánh phụ tách sang bên và đường quay lại đi vòng ngoài. Ghi kết quả trên mũi tên rẽ nhánh. Với luồng qua nhiều vai trò, làm rõ từng lần bàn giao. |
| Ai có thể duyệt, thực hiện hoặc điều phối? | Dùng bảng bước, người chịu trách nhiệm, điều kiện, hành động và bước kế tiếp. Ghi rõ quyền xử lý ngoại lệ. |
| Hồ sơ cụ thể đang chờ gì? | Trên màn hình rộng, đặt bước cần xử lý hoặc kết quả ở bên trái, tiến trình dọc ở bên phải. Trên điện thoại, đặt phần xử lý trước. Đánh dấu bước hiện tại và người được giao. Khi bị chặn, hiện nguyên nhân và người có thể chuyển giao. |
| Hồ sơ đã đi qua những bước nào? | Mặc định mở **Sơ đồ quy trình** của phiên bản đã dùng. Khi hồ sơ chạy, đánh dấu đường thực tế và bước hiện tại bằng ký hiệu, nhãn và màu. Giảm độ nổi của nhánh chưa đi, giữ chữ dễ đọc. **Lịch sử từng lượt** ghi riêng mỗi lần quay lại. |

Mỗi phiên bản mẫu có thể có một phòng chủ quản trong công ty. Quản trị mẫu chọn phòng trên bản nháp. Phiên bản sao chép kế thừa phòng của bản nguồn. Phòng chủ quản xác định nơi trưởng phòng được chọn mẫu khi lập kế hoạch. Việc đọc, gửi và xử lý hồ sơ tuân theo quyền Quy trình hiện hành. [Quy tắc kế hoạch năm](ANNUAL-PLANNING-RULES.md)

Trong tab **Mẫu quy trình**, mỗi mã mẫu trong công ty chiếm một dòng. Bộ lọc mặc định **Đang dùng và nháp** hiển thị các mã còn bản đang phát hành hoặc bản nháp. Người quản lý tìm lại mã chỉ còn phiên bản đã ngừng dùng bằng bộ lọc **Đã ngừng dùng** hoặc **Tất cả trạng thái**. Mở chi tiết để chọn phiên bản, xem sơ đồ hoặc thao tác trên đúng bản đã chọn. Liên kết đến một phiên bản phải mở đúng bản đó trong phạm vi được xem. Người có quyền tạo hồ sơ chọn **Dùng mẫu** để mở phiếu theo bản đang phát hành. Trong tab **Hồ sơ**, người dùng lọc hồ sơ đã gửi, đang chờ mình xử lý hoặc thuộc phạm vi điều phối theo quyền được cấp. Chi tiết hồ sơ có lối về tab và bộ lọc đã mở, kể cả khi người dùng đi từ Bàn làm việc.

Trong trình thiết kế, dành chiều cao cho sơ đồ dọc. Đặt thư viện khối ở bên trái trên máy tính và mở bằng **Thêm khối** trên điện thoại. Người thiết kế có thể mở thao tác ngay tại nền, khối hoặc đường nối bằng chuột phải, bàn phím hoặc nút thao tác. Bảng thuộc tính và thao tác chèn, sửa nhãn, yêu cầu nhập liệu hoặc bỏ nối phải áp dụng đúng đối tượng đang chọn, kể cả khi một bước có nhiều đường ra.

ERP tự xếp toàn bộ sơ đồ một lần khi tạo mẫu và lưu vị trí các khối cùng bản nháp. Khi mở mẫu hoặc chạy hồ sơ, dùng lại bố cục đã lưu. Khi AI sửa mẫu, giữ ID và vị trí của các khối còn dùng, chỉ tìm chỗ cho khối mới. Người thiết kế có thể kéo khối để điều chỉnh.

Cách vẽ đường quay đi theo từng bản thiết kế. Với mẫu dùng đường quay sát nhánh, ưu tiên khoảng trống bên cạnh hai bước cùng cột. Khi khoảng trống đã có đường quay khác hoặc bị khối chắn, vẽ vòng ngoài.

Dùng cùng ký hiệu ở thư viện khối, sơ đồ thiết kế và hồ sơ. Vòng tròn viền mảnh biểu thị Bắt đầu, vòng tròn viền đậm biểu thị Kết thúc. Khối Thực hiện và Phê duyệt dùng chữ nhật bo góc với biểu tượng riêng. Hình thoi × biểu thị Điều kiện. Hình thoi + biểu thị Tách song song hoặc Chờ tất cả, kèm tên vai trò của cổng. Việc mở thuộc tính hoặc điều chỉnh tỷ lệ xem chỉ tác động đến cách hiển thị.

Áp dụng [chuẩn trực quan chung](FRONTEND-RULES.md#2-trình-bày-trực-quan). Khi đánh giá bản thiết kế, thử một hồ sơ bị chặn và kiểm tra người xem có nhận ra nguyên nhân, người có thể chuyển giao và bước tiếp tục hay không. Với luồng dài, giữ đường đi chính trên hình tổng quan và tách nhánh đặc biệt sang bảng hoặc sơ đồ con. Khi đổi bước, quyền hoặc kết quả, cập nhật hình, bảng và tiêu chí nghiệm thu cùng nhau. Tham chiếu [sơ đồ trong plan Quy trình](../../docs/plans/WORKFLOW-CHECKLIST.md#luồng-hồ-sơ-để-đánh-giá).

Trước khi sửa cấu trúc bảng Quy trình, báo người phụ trách các bảng/cột bị ảnh hưởng, tác động tới mẫu và hồ sơ đã có, cùng phạm vi áp dụng migration.

## Làm việc với Quy trình trong chat

- Người dùng có thể hỏi về mẫu, hồ sơ và bước đang chờ trong phạm vi được xem. Tra người xử lý theo quyền điều phối. Liên kết và dữ liệu của hội thoại phải được kiểm tra lại khi quyền hoặc phạm vi hồ sơ thay đổi.
- Khi phân công một bước, tra người có quyền duyệt hoặc thực hiện bước đó. “Trưởng phòng HCNS” là người được gán phụ trách phòng HCNS trong cơ cấu công ty. Nếu chưa xác định được người phù hợp, hỏi tiếp trong chat Quy trình. Danh sách chọn người nhận phiếu hỗ trợ chỉ dành cho yêu cầu hỗ trợ.
- Đề xuất phải cho thấy đối tượng, bước xử lý và kết quả của nút xác nhận. Thiết kế mẫu, phát hành, lập hồ sơ nháp và gửi hồ sơ là các thao tác riêng. Người duyệt hoặc thực hiện chọn đúng bước, đường đi và lý do theo mẫu đang chạy.
- Xác nhận lấy đề xuất đã lưu trong tin nhắn của chính tài khoản. Thay đổi nghiệp vụ, lịch sử, thông báo và kết quả xác nhận cùng giao dịch. Mở lại thẻ đã xác nhận trả về kết quả cũ. Dùng cùng quy tắc phân công, phân quyền và kiểm tra phiên bản với màn hình Quy trình.

## Nhánh song song và điều kiện đi tiếp

- Đã chốt nghiệp vụ: các nhánh được mở đồng thời và xử lý độc lập. Nhánh hoàn thành giữ nguyên kết quả, chờ các nhánh còn lại; chỉ khi tất cả nhánh của cùng lượt hoàn thành và tới điểm hợp, hệ thống mới mở node kế tiếp được chỉ định trong sơ đồ, đúng một lần.
- Nhánh còn xử lý, bị chặn hoặc đang bổ sung không làm các nhánh đã hoàn thành phải chạy lại; không tự đóng nhánh khác chỉ vì một nhánh hoàn thành trước. Người dùng thấy rõ nhánh đã xong và nhánh đang chờ. Không cho đường kết thúc/từ chối trong nhánh khi chưa có chính sách riêng. Thao tác hủy toàn hồ sơ hiện có của MANAGE đóng mọi bước còn mở và lượt nhóm, giữ nguyên kết quả/lịch sử đã xong; hoàn thành một nhánh không tự hủy nhánh khác.
- Với luồng cũ chỉ kích hoạt một nhánh được chọn, C/D/E có thể nối thẳng tới F; không cần node ANY. Phạm vi mở rộng hiện tại là **Tách song song** và **Chờ tất cả (+)**, chưa gồm lấy kết quả nhánh đầu hoặc ngưỡng 2/3. Ký hiệu và nhãn phải phân biệt rõ với khối xử lý/chọn đường thông thường, không chỉ dùng màu.
- Phạm vi kỹ thuật, sơ đồ và kiểm chứng tại [plan nhánh song song](../../docs/plans/WORKFLOW-CHECKLIST.md#nhánh-song-song-và-chờ-đủ-nhánh--triển-khai-30112026). Engine/node/schema đã triển khai và kiểm chứng local; migration và bằng chứng xem plan. Nhóm một tầng có cặp tách/hợp, cho nhiều bước và trả bổ sung trong mỗi nhánh; chặn nhánh chéo/đi tắt/kết thúc trong nhóm. Thao tác nhánh xác định bằng step ID và phiên bản bước, không dùng phiên bản hồ sơ để khóa chéo các nhánh.

## QR hồ sơ và tài liệu

- Đã chốt cách lấy địa chỉ ngày 28/11/2026: dùng origin của trang ERP đang mở, kế thừa QR tài sản. QR chứa đường dẫn tới ID hồ sơ cụ thể; không thêm `BASE_URL`, tên miền ghi cứng hoặc màn hình cấu hình địa chỉ QR. Local, LAN và VPS tự theo địa chỉ truy cập tại thời điểm tạo.
- Tác vụ xuất tài liệu giữ origin của yêu cầu khởi tạo đã được kiểm tra, kể cả khi xử lý nền; không lấy hostname nội bộ của worker làm địa chỉ QR. URL dùng để mã hóa, không phải quyền đọc hồ sơ. Tệp/tem đã xuất giữ URL đã ghi; mở bằng địa chỉ khác để tạo bản mới không sửa bản cũ.
- QR hồ sơ nằm mặc định ở góc dưới bên phải từng trang phiếu do hệ thống sinh và từng trang bản in tài liệu gắn với hồ sơ. Bản in được tạo từ tệp nguồn riêng tư. Tải bản gốc để đối chiếu giữ đúng nội dung đã tải lên.
- Quản trị viên có thể bật **Ký xác nhận bằng QR nhân sự** cho từng bước Thực hiện hoặc Phê duyệt. Người được giao bấm ký bằng tài khoản của mình. Ô ký trên hồ sơ và phiếu xuất dùng nhân sự, tên và thời điểm của sự kiện ký thành công. Khi chuyển giao, người tiếp nhận ký bằng danh tính của mình. Khi bước mở lại, ô của bước đó chờ ký lại và lịch sử giữ lần ký trước.
- Bước tự động, lưu dở, chuyển giao, kết thúc từ chối và đường trả về được cấu hình bỏ ký đều không sinh chữ ký. QR nhân sự mở hồ sơ nhân sự theo quyền hiện có. QR chân trang mở hồ sơ quy trình. [Mẫu Đề nghị thanh toán có bốn ô xác nhận](../../docs/plans/WORKFLOW-CHECKLIST.md#đề-nghị-thanh-toán-có-bốn-ô-xác-nhận-bằng-qr-nhân-sự)
- Kho Quy trình sử dụng bản sao mẫu Word theo công ty. Phiếu đầu ra thuộc từng hồ sơ hoàn tất. Mỗi lần xem, in hoặc tải phải kiểm tra quyền xem hồ sơ. Bản PDF chỉ đọc để in lấy từ đúng bản Word đã lập. Phạm vi và kiểm chứng nằm tại [plan tài liệu và QR quy trình](../../docs/plans/WORKFLOW-DOCUMENT-QR-CHECKLIST.md).

## Hủy hồ sơ đang xử lý

Nghiệp vụ đã chốt, chờ triển khai đầy đủ. Người lập hồ sơ được hủy hồ sơ đang xử lý của chính mình và ghi lý do một lần. Hệ thống dừng các lượt còn mở trong hồ sơ và báo cho người đang chờ xử lý. Các hồ sơ hoặc công việc độc lập có liên kết tiếp tục theo trạng thái riêng.

Hồ sơ đã hủy vẫn giữ kết quả từng lượt và người thực hiện. Nếu đã gắn hạng mục kế hoạch năm, hạng mục hiển thị một hồ sơ **Đã hủy** và ghi nhận phần việc từng người thực sự đã làm. Việc chỉ được phân công hoặc nhận thông báo chưa đủ căn cứ ghi nhận. [Tình huống nghiệm thu và quyền hiện có](../../docs/plans/WORKFLOW-CHECKLIST.md#luồng-hồ-sơ-để-đánh-giá)

## Ràng buộc của bản nháp kỹ thuật

- Quyền dùng `workflowActions`/`canWorkflow`: VIEW/CREATE/APPROVE/EXECUTE/MANAGE. MANAGE cho phép xem toàn công ty và điều phối; quản lý mẫu còn yêu cầu quyền quản trị hệ thống (ACCOUNTS MANAGE và ROLES MANAGE trên cùng tài khoản); không gồm gửi, duyệt hoặc thực hiện. Các hành động còn lại cần VIEW và quyền tương ứng trên cùng tài khoản.
- Đọc lọc công ty và hồ sơ của người gửi/người được giao, kể cả bước đã xử lý; chỉ MANAGE đọc toàn công ty. Quản trị đủ quyền có thể thiết kế mẫu dù chưa gắn nhân sự.
- CREATE/APPROVE/EXECUTE cần nhân sự ACTIVE. Người gửi được duyệt hoặc từ chối hồ sơ của mình khi bước phê duyệt giao cho chính họ và tài khoản đang dùng có quyền xem, duyệt. Họ phải chủ động chọn kết quả. Chuyển giao, hủy hoặc từ chối cần có lý do theo quy trình.
- Chỉ phân công nếu một tài khoản đang mở của người đó có đủ VIEW và hành động; không hợp nhất quyền từ nhiều tài khoản. Mất quyền/nghỉ việc phải bị chặn tại server.
- Chốt phòng người gửi lúc gửi; phân giải head khi kích hoạt bước, bước đã giao giữ nguyên. Thiếu người/quyền thì chặn gửi hoặc BLOCKED; điều phối chuyển giao để xử lý. UI kiểm tra điều kiện người được giao để hiển thị vướng mắc, không giả định đã có job nền.
- Mutation qua `src/actions/workflow.ts`, đọc lại actor/trạng thái/quyền trong transaction; state, assignment và history cùng commit. Khóa và ràng buộc SQL theo mục DB của plan, không gọi dịch vụ ngoài trong transaction.
- Áp dụng [quy tắc chuông theo tài khoản](PROFILE-DASHBOARD-RULES.md#thông-báo-theo-tài-khoản-cho-mọi-phân-hệ). Mỗi lần giao bước, kể cả quay lại và chuyển giao, báo các tài khoản đủ quyền xử lý của nhân sự được giao. Bước tạm dừng báo người có quyền điều phối cùng công ty. Khi hồ sơ kết thúc, báo người lập. Hủy hồ sơ đang chạy còn báo người có bước đang chờ xử lý. Thông báo và sự kiện lịch sử tương ứng được lưu trong cùng giao dịch.
- Với mẫu sơ đồ, cạnh do quản trị vẽ quyết định bước tới. Đường quay lại kích hoạt một lượt mới trong cùng hồ sơ. Điểm kết thúc quyết định trạng thái và đầu ra.
- Bước Thực hiện và Phê duyệt có bốn cách phân công. **Người tạo đơn** là người lập hồ sơ. **Quản lý người tạo đơn** là người phụ trách phòng của người tạo đơn khi bước được mở, theo phòng đã chốt lúc gửi. Với **Nhân sự cụ thể**, người thiết kế chọn một người trong danh bạ và mẫu lưu ID nhân sự.
- Với **Do bước trước chỉ định**, mẫu không gắn sẵn người. Người có quyền thực hiện thao tác chọn phòng và nhân sự cho từng bước sắp mở trên đường đã chọn. Khi gửi hồ sơ, người gửi chọn nếu bước đầu cần chỉ định. Tại **Tách song song**, chỉ hỏi các bước đầu nhánh cần chỉ định. Tại **Chờ tất cả**, người đưa nhánh cuối đến điểm hợp chọn cho bước tiếp theo nếu cần. Mỗi lượt quay lại chọn mới. Không yêu cầu quyền điều phối để giao bước theo mẫu.
- Kiểm tra đúng bước, phòng, nhân sự đang làm việc, công ty và tài khoản đủ quyền ngay khi chuyển. Nếu thiếu, sai hoặc thừa phân công, giữ nguyên cả lượt. Mỗi nhánh dùng cơ chế giao và báo tin hiện có. Không tự gán người từ nội dung chữ, kể cả khi tên trùng danh bạ. [Phân công khi chuyển bước](../../docs/plans/WORKFLOW-CHECKLIST.md#phân-công-khi-chuyển-bước)
- Nội dung mẫu đã phát hành bất biến. Quản trị mẫu có thể xóa vĩnh viễn từng phiên bản nháp, đang phát hành hoặc đã ngừng dùng khi phiên bản chưa gắn với bất kỳ hồ sơ hay hạng mục kế hoạch năm nào. Xác nhận theo mã, tên và phiên bản. Xóa cùng các bước mẫu và ghi nhật ký trong một giao dịch. Với mẫu đang phát hành đã có liên kết, dùng **Ngừng dùng** để dừng nhận hồ sơ mới. Giữ hồ sơ và lịch sử. Lập lại hồ sơ bị từ chối tạo nháp mới liên kết bản cũ. Danh sách hồ sơ giới hạn 200 hồ sơ cập nhật gần nhất trong phạm vi được xem và ghi rõ trên giao diện. Dashboard đếm độc lập theo [rule cá nhân](PROFILE-DASHBOARD-RULES.md).
- Ở khối Bắt đầu, quản trị mẫu có thể thêm trường **Tháng đề nghị cấp**. Người gửi chọn tháng/năm của nhu cầu để hạng mục kế hoạch tổng hợp đúng kỳ. Phiếu đề nghị tháng 1 gửi vào cuối tháng 12 thuộc kế hoạch của năm sau.
- Bắt đầu, Thực hiện và Phê duyệt có thể có biểu mẫu văn bản theo phiên bản. Mỗi trường có mã ổn định khi đổi nhãn hoặc vị trí. Người lập lưu dở phiếu khởi tạo rồi gửi khi đủ trường bắt buộc. Chỉ người được giao và có quyền xử lý lượt hiện tại được đọc, sửa bản đang làm của bước. Chuyển giao cùng lượt giữ bản đang làm. Khi nộp, ghi câu trả lời theo từng lượt trong lịch sử hồ sơ. Người thiết kế có thể cấu hình đường trả bổ sung cho đi tiếp khi biểu mẫu chưa đủ và yêu cầu lý do riêng. Lưu dở chỉ phản hồi cho người bấm. [Thiết kế biểu mẫu](../../docs/plans/WORKFLOW-CHECKLIST.md#phiếu-khởi-tạo-và-nội-dung-làm-việc-tại-bước)
- Quyền được cấp tại `/roles`; vào workflow chỉ dùng quyền đã có. Chỉ quản trị hệ thống có WORKFLOW MANAGE thấy nút tạo mẫu, sửa nháp, sao chép, phát hành, ngừng dùng và xóa phiên bản đủ điều kiện. Máy chủ kiểm lại khi ghi. Người thiếu quyền nhận thông báo; liên kết quản lý phân quyền chỉ dành cho ROLES MANAGE. Không tự gán người, cấp grant hay phát hành mẫu cho dữ liệu vận hành.

- Phiếu quy trình thực hiện theo bước và quyền WORKFLOW. Người quản lý vật tư ghi nhận tiêu hao trực tiếp tại [phân hệ Vật tư](INVENTORY-MANAGEMENT-RULES.md). Các sự kiện vật tư đã ghi trước khi tách vẫn thuộc lịch sử của hồ sơ.
