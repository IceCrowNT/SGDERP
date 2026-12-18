# Soạn thảo, thẩm định và quản lý hợp đồng

## Phạm vi đã chốt

- Hợp đồng là tính năng độc lập. PC01 mô tả nghiệp vụ của Hợp đồng. Phân hệ tự quyết định bước kế tiếp, quyền xử lý, trạng thái và lịch sử của từng hợp đồng. Việc lập và xử lý hợp đồng hoạt động độc lập với mẫu, hồ sơ và quyền của phân hệ Quy trình.
- Người lập chọn mẫu từ thư viện Tài liệu hoặc tải Word/PDF. Sửa Word trực tiếp trên ONLYOFFICE. Với PDF, đánh dấu đoạn hoặc vùng, bình luận và tải bản thay thế nếu cần sửa. Ý kiến gắn với đúng bản đã nhận.
- Lần trình đầu tạo bản đầu tiên. Sau đó chỉ tạo phiên bản mới khi trình nội dung đã thay đổi. Lưu nháp, giải trình hoặc trình lại nguyên nội dung không làm tăng số bản. Mỗi lần trình lại vẫn là một đợt xử lý mới.
- Dùng danh tính, cơ cấu phòng ban và [chuông chung theo tài khoản](PROFILE-DASHBOARD-RULES.md#thông-báo-theo-tài-khoản-cho-mọi-phân-hệ) của ERP. Quyền xử lý hợp đồng được xét riêng theo công ty, hồ sơ và vai trò của từng lượt.

## Sổ hợp đồng và hồ sơ nháp

- Quyền lập yêu cầu tài khoản gắn với nhân sự đang làm việc và có phòng công tác. Mã hồ sơ do ERP cấp. Lưu nháp cần tên hợp đồng, có giá trị thì phải kèm tiền tệ. Chỉ người lập đúng tài khoản và nhân sự còn quyền lập được sửa thông tin nháp.
- Sổ, kết quả tìm kiếm, số đếm và chi tiết cùng tuân thủ quyền đọc. Mục chờ xử lý chỉ tính lượt đang mở của đúng người, đúng vai trò, đợt và phiên bản. Người đã tham gia vẫn vào sổ để tra cứu sau khi hết quyền xử lý.

## Quyền đọc hợp đồng

- **Đọc toàn bộ hợp đồng** là quyền đọc cao nhất trong phạm vi công ty. Người có quyền này xem được cả các hợp đồng mình chưa tham gia. Quyền đọc không tự cấp quyền sửa, giao việc, thẩm định, duyệt hay ký.
- Người lập và người đã tham gia một hợp đồng được đọc toàn bộ hồ sơ đó qua mọi giai đoạn, gồm các phiên bản trước và sau khi tham gia, tệp đính kèm, ý kiến và hồ sơ đã lưu trữ. Áp dụng cùng một nguyên tắc đọc trong và sau quá trình xử lý.
- Khi bàn giao, kết thúc lượt hay hủy hồ sơ, người từng tham gia giữ quyền đọc. Quyền xử lý xét riêng theo người nhận, bước đang mở và quyền chức năng hiện tại. Có tên trong phòng ban chưa đủ để được xem hồ sơ.
- Với lượt Pháp chế gửi chung, mọi người nhận đủ hai quyền được mở cùng hồ sơ. Chỉ mở xem chưa xác định người thẩm định. Khi đã có người kết luận hoặc giao đích danh, lượt chung kết thúc. Người chỉ xem qua lượt chung muốn tiếp tục đọc cần có căn cứ khác, chẳng hạn đã tham gia trước đó.
- Phiên bản dùng để xác định văn bản được thẩm định, bình luận, duyệt hoặc ký. Không phân quyền đọc theo phiên bản và không lập bảng phân quyền hợp đồng riêng.

## Luồng PC01

1. **Duyệt nội bộ khi trình.** Nhân viên trực thuộc phòng trình Trưởng phòng. Nhân viên thuộc bộ phận trình Trưởng bộ phận trước, sau đó đến Trưởng phòng. Có trang duyệt cho Trưởng bộ phận. Khi người lập chính là người phụ trách cấp duyệt liền sau, ghi nhận tự duyệt đúng cấp đó và chuyển tiếp. Trưởng bộ phận lập vẫn phải qua Trưởng phòng. Trưởng phòng lập chuyển sang Pháp chế. Không tự duyệt khi lưu nháp. Đây là yêu cầu riêng của PC01 khi trình, chưa thay đổi cách duyệt của tính năng khác.
2. **Thẩm định lần đầu.** Pháp chế kết luận, sau đó Kế toán trưởng kiểm tra và duyệt, rồi Trưởng phòng Kế toán duyệt. Xác định hai nhiệm vụ Kế toán theo từng quyền chức năng trong ma trận. Đủ các cấp áp dụng mới có **bản chốt mức 1**.
3. **Trả bổ sung trước chốt mức 1.** Trả người lập. Khi gửi lại, bắt đầu từ cấp duyệt nội bộ đầu tiên áp dụng cho người lập, kể cả khi chỉ giải trình. Giữ lịch sử và ý kiến của đợt trước.
4. **Thương thảo.** Người lập là người thương thảo mặc định. Dùng bản chốt mức 1 làm căn cứ ban đầu. Khi thay đổi nội dung, chọn Pháp chế, Kế toán hoặc cả hai thẩm định lại. Chờ đủ bên được chọn, trở về người lập để tiếp tục thương thảo. Lặp đến khi người lập xác nhận không còn thay đổi.
5. **Duyệt đồng thời.** Bốn vai trò cùng duyệt một phiên bản trong một đợt gồm Trưởng phòng của người lập, người kết luận Pháp chế, Kế toán trưởng và Trưởng phòng Kế toán. Trưởng bộ phận chỉ duyệt nội bộ. Nếu Trưởng phòng là người lập, tự ghi nhận riêng phần Trưởng phòng khi mở đợt cuối, còn chờ ba vai trò kia. Chỉ chuyển ký nháy khi đủ **4/4**. Nếu một người yêu cầu sửa, dừng đợt, đóng các lượt còn chờ, giữ lịch sử và trả người lập về **thương thảo** để thẩm định lại. Mỗi đợt mới xét lại điều kiện tự duyệt và không kế thừa phiếu đồng ý cũ.
6. **Ký nháy và trình ký.** Người lập xác nhận trên ERP để ký nháy bằng QR nhân sự. QR hợp đồng đặt ở góc dưới bên trái mọi trang của bản in hợp đồng và từng tài liệu đính kèm. Bản số đã ký nháy chuyển ngay đến người lưu trữ. Bản giấy trình Tổng Giám đốc ký rồi chuyển Văn thư.
7. **Đối chiếu và kết thúc.** Thực hiện theo [đối chiếu bản ký](#đối-chiếu-bản-ký). Chỉ khi Văn thư duyệt lưu sau đối chiếu, bản số mới được lưu chính thức và hồ sơ mới hoàn thành.

## Phân công thẩm định pháp chế

- Tách hai quyền **Thẩm định pháp chế** và **Giao việc thẩm định**. Xét quyền của tài khoản trong công ty, không yêu cầu người thẩm định thuộc một phòng cụ thể. Bước Trưởng phòng của người lập duyệt vẫn theo cơ cấu của người lập.
- Cùng gửi đến tất cả tài khoản đủ cả hai quyền. Mỗi người có thể trực tiếp kết luận hoặc giao đích danh cho người có quyền thẩm định. Một quyết định hợp lệ đầu tiên kết thúc cơ hội xử lý của những người còn lại trong lượt chung. Mở đọc trước không giữ chỗ. Người thực sự kết luận là người thẩm định của hợp đồng.
- Người giao được theo dõi, thu hồi hoặc giao lại lượt còn mở khi đủ quyền. Người chỉ có quyền chuyên môn chưa được giao không mặc nhiên đọc được hợp đồng.
- Từ khi xác nhận giao, người nhận được đọc hồ sơ, đánh dấu, ghi ý kiến, yêu cầu người lập bổ sung và trực tiếp kết luận. Mỗi lượt chỉ một người có quyền kết luận cho Pháp chế. Khi hoàn tất thẩm định lần đầu, hồ sơ chuyển thẳng sang Kế toán. Người thực hiện thẩm định pháp chế tham gia duyệt đồng thời trước khi ký.

## Đối chiếu bản ký

- Văn thư nhận hợp đồng giấy đã ký. Văn thư hoặc Kế toán được phân công nhập bản quét. AI đối chiếu theo trang với đúng bản số đã ký nháy, liệt kê khác biệt và phần không đọc chắc chắn để Văn thư kiểm tra. Quyền nhập bản quét không tự cấp quyền duyệt lưu hoặc hủy.
- Khi AI phát hiện khác biệt, báo ngay qua chuông cho người kết luận Pháp chế, Kế toán trưởng và Trưởng phòng Kế toán đã tham gia đợt duyệt của bản đó. Mở thông báo vào báo cáo sai khác của đúng hợp đồng. Họ chỉ xem báo cáo và trao đổi trực tiếp với Văn thư bên ngoài ERP. Không tạo thêm lượt, không yêu cầu trả lời, xác nhận đã xem hoặc duyệt lại trên ERP.
- **Xác nhận lưu trữ** sau khi nhận giấy, đối chiếu và Văn thư quyết định lưu, kể cả khi các bên đã trao đổi và thống nhất tiếp tục lưu dù có khác biệt. AI không quyết định thay Văn thư.
- **Hợp đồng có thay đổi, cần kiểm tra** là thao tác của Văn thư để đưa hồ sơ sang **Chờ xác nhận lại**. Giữ cả hai bản và báo cáo. Văn thư vẫn giữ quyền xử lý, sau khi trao đổi chọn tiếp tục lưu hoặc hủy. Không chờ đủ lượt đọc thông báo.
- **Hủy bộ hợp đồng** giữ hồ sơ, các bản, tệp và lịch sử ở trạng thái **Đã hủy**. Nếu làm lại, lập hồ sơ mới từ đầu. Không mở lại hoặc ghi đè hồ sơ đã hủy.

Các tình huống cần thử, kỹ thuật và ngoại lệ còn mở nằm tại [plan Hợp đồng](../../docs/plans/CONTRACT-MANAGEMENT-CHECKLIST.md#các-quyết-định-trước-khi-triển-khai-pc01).
