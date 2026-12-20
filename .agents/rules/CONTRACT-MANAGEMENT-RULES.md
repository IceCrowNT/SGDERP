# Soạn thảo, thẩm định và quản lý hợp đồng

## Phạm vi đã chốt

PC01 áp dụng [quy ước phiên bản và xác nhận chỉnh sửa](#phien-ban-nghiep-vu) và [hai cấp duyệt riêng của KHĐT](#duyet-noi-bo-khdt). Ký nháy và lưu trữ thuộc các giai đoạn sau.

- Hợp đồng là tính năng độc lập. PC01 mô tả nghiệp vụ của Hợp đồng. Phân hệ tự quyết định bước kế tiếp, quyền xử lý, trạng thái và lịch sử của từng hợp đồng. Việc lập và xử lý hợp đồng hoạt động độc lập với mẫu, hồ sơ và quyền của phân hệ Quy trình.
- Người lập chọn mẫu từ thư viện Tài liệu hoặc tải Word/PDF. Có thể đổi lựa chọn trước khi lưu. Từ khi ERP nhận tệp vào hồ sơ, khóa nguồn V0, kể cả khi còn nháp. Người lập được sửa thông tin sổ, đọc và tải PDF. Chặn sửa trực tiếp, thay nguồn và ghi từ phiên trình soạn thảo cũ. Giữ từng bản đã trình và ý kiến gắn với bản đó.
- Ở màn hình chi tiết, Card văn bản hiển thị liên tục từ trang đầu đến hết hợp đồng. Giữ thanh công cụ trong tầm nhìn khi cuộn. Khi đủ chỗ cho hai cột, ghim Card hồ sơ bên cạnh văn bản. Người dùng có thể cuộn phần nội dung dài của từng thẻ mà vẫn thấy hàng Thông tin, Tiến độ và Ý kiến.
- Trong **Tiến độ**, mặc định mở **Sơ đồ** theo phiên bản và đợt xử lý hiện tại của hồ sơ. Khi đọc bản cũ, ghi rõ bản đang đọc và bản đang xử lý. Mỗi cấp thẩm định chỉ tính một kết luận đồng ý trong đúng bản và đợt, kể cả khi một người giữ nhiều vai trò. Phân biệt bước đã qua, đang xử lý, bị trả và nhánh dự kiến. **Lịch sử** giữ các lượt của mọi đợt. Xem chi tiết, mở rộng hay thu gọn sơ đồ không chuyển bước hoặc thay đổi văn bản.
- Người có lượt duyệt, thẩm định hiện hành hoặc người lập đang bổ sung hay thương thảo có thể trả lời ý kiến gốc trên bản đang xử lý. Mỗi phản hồi dài từ 1 đến 3.000 ký tự, không giới hạn số phản hồi trực tiếp. Người chỉ có quyền đọc được xem toàn bộ trao đổi. Bấm **Về đầu hồ sơ** chỉ đưa người dùng về khu vực thao tác, giữ nguyên tab, bản đang xem và trạng thái xử lý.
- Người có lượt duyệt hoặc thẩm định bôi đoạn chữ trên một trang và ghi nội dung thay thế. Đây là chỉnh sửa bắt buộc. Kiểm tra vị trí và khả năng áp dụng cùng các mục đã ghi trước khi lưu, để người thẩm định sửa ngay nếu có xung đột. Ghi chú, khoanh vùng và trả lời chỉ dùng để trao đổi. Người lập không được thay câu, bỏ chọn, từ chối hay hoàn tác từng chỉnh sửa.
- Khi trả bổ sung trước chốt mức 1, trình lại áp dụng toàn bộ chỉnh sửa bắt buộc. Nếu chỉ có yêu cầu giải trình hoặc bổ sung mà không có đoạn thay thế, cho phép giải trình hoặc nộp tệp bổ sung riêng. Nguồn cũ vẫn còn trong lịch sử.
- Chỉ chuyển bước khi PDF khớp bản nguồn. Nếu thiếu PDF của Word, ERP tạo lại bản xem. Người lập được xem thông tin trạng thái và thử lại khi có lỗi.
- Tô vùng góp ý theo vai trò của lượt đã ghi ý kiến. Pháp chế màu nâu, Kế toán trưởng và Trưởng phòng Kế toán màu xanh dương. Hiện cả tên vai trò để phân biệt khi cùng người tham gia nhiều bước.
- Áp dụng [phiên bản nghiệp vụ](#phien-ban-nghiep-vu) thống nhất trên sổ, chi tiết, ý kiến, tiến độ và chuông.
- Dùng danh tính, cơ cấu phòng ban và [chuông chung theo tài khoản](PROFILE-DASHBOARD-RULES.md#thông-báo-theo-tài-khoản-cho-mọi-phân-hệ) của ERP. Quyền xử lý hợp đồng được xét riêng theo công ty, hồ sơ và vai trò của từng lượt.

## Sổ hợp đồng và hồ sơ nháp

- **Phạm vi đã chốt cho 2.1.** Cho phép chọn tệp ngay khi lập mới và tự động gợi ý thông tin có nguồn trước khi lưu. Người lập kiểm tra, chỉnh sửa và lưu hồ sơ cùng tệp một lần. Vẫn cho nhập tay. Không tạo hồ sơ khi hủy thao tác lập mới.
- **Ngày và giá trị.** Khi lập mới, để trống ngày ký, ngày hiệu lực và ngày hết hiệu lực cho đến khi người lập nhập hoặc văn bản có căn cứ rõ. Khi đọc lại, giữ các ô đã có và cả ô vừa được người lập xóa. Ngày mở đầu, thời hạn thuê và đơn giá theo kỳ có nguồn để đối chiếu. Không tự coi ngày mở đầu là ngày ký, thời hạn thuê là hiệu lực hợp đồng hay giá theo kỳ là tổng tiền. Khi hiệu lực phụ thuộc ngày ký, chỉ điền ngày bắt đầu nếu xác định được ngày ký và qua kiểm tra cấu hình.
- **Phân công khi đọc hợp đồng.** OpenAI trực tiếp đọc và hiểu văn bản trong hai phiên theo hướng dẫn của Trợ lý Hợp đồng. ERP lấy chữ và vị trí nguồn, bảo vệ dữ liệu, kiểm tra kết quả và điền các ô có căn cứ. Kể cả khi ERP chưa nhận diện được trường hoặc chủ đề nào, OpenAI vẫn cần được đọc phần văn bản được phép của từng phiên. Không dùng danh sách ứng viên do mã nguồn nhận diện làm điều kiện để AI tìm thông tin.
- **Phiên 1 khi lập mới.** OpenAI đọc phần thông tin chung và các bên để xác định tên, loại, số hợp đồng và đối tác theo ngữ cảnh. Cho phép tên và mã số thuế doanh nghiệp ở phiên này. Tách riêng nội dung điều khoản. Tệp gốc, thông tin cá nhân, số tiền và ngày cụ thể ở lại ERP. Mỗi gợi ý cần chỉ được nguồn để người lập đối chiếu.
- **Trợ lý Hợp đồng.** Dùng chung một Trợ lý Hợp đồng theo công ty qua OpenAI, không triển khai máy chủ AI riêng. Khi nhập tệp ở mốc 2.1, mặc định gọi hai lần độc lập. Lần đầu hỗ trợ điền biểu mẫu. Lần sau tự động rà soát điều khoản, kể cả khi đã điền đủ các ô. Cả hai lần tuân thủ [giới hạn dữ liệu](../../docs/plans/CONTRACT-MANAGEMENT-CHECKLIST.md#cấu-hình-ai-riêng-cho-hợp-đồng). Đối chiếu bản ký là nghiệp vụ riêng ở mốc 6. Người được phân công thực hiện việc ký, duyệt và lưu trữ theo PC01.
- **Phiên 2 khi lập mới.** OpenAI đọc nội dung điều khoản đã che thông tin định danh, phân biệt ý nghĩa các khoản tiền, mốc thời gian và nêu điểm cần kiểm tra theo hướng dẫn. ERP giữ bảng đối chiếu tại chỗ để khôi phục giá trị và trích đoạn gốc từ đúng tệp. Không chuyển tên, mã số thuế hay lịch sử phiên 1 sang phiên 2. Xem [phạm vi đọc ở mốc 2.1](../../docs/plans/CONTRACT-MANAGEMENT-CHECKLIST.md#cấu-hình-ai-riêng-cho-hợp-đồng).
- **Đổi tệp, gỡ tệp và đọc lại.** Giữ mọi giá trị đang có, kể cả thông tin được điền tự động và ô người lập chủ động xóa trong lần nhập này. Khi đổi hoặc gỡ tệp, bỏ gợi ý và trích dẫn cũ, bỏ qua phản hồi về muộn. Chỉ tự điền ô trống chưa sửa. Nếu thông tin còn lại trong cặp đối tác và mã số thuế hoặc giá trị và tiền tệ đã có, chỉ tự bổ sung khi khớp với nguồn mới. Nếu có khác biệt, hiển thị hai giá trị kèm nguồn mới. **Dùng gợi ý** chỉ thay ô được chọn. **Lưu nháp** mới ghi thông tin vào hồ sơ.
- **Đọc lại nháp.** Người lập có thể xem gợi ý tại chỗ. Khi chọn **Nhờ AI rà soát**, dùng đủ hai phiên như lúc lập mới, kiểm tra lại quyền, tệp và phiên bản trước khi trả kết quả. Mỗi phiên trả riêng kết quả và lỗi. Chỉ người lập quyết định lưu.
- **Cấu hình chung.** Quản trị viên có quyền quản lý kết nối nhập hướng dẫn vào một ô, mỗi dòng một quy tắc. Chỉ áp dụng quy tắc được nhận diện. Không chuyển nguyên văn hướng dẫn tự nhập ra ngoài. Khi cấu hình cũ khác nhau, quản trị viên chọn rõ kết nối, mô hình và giá dùng chung. Quyền mở hồ sơ vẫn theo PC01.
- Khi trình, chỉ yêu cầu tên hợp đồng và bản PDF đọc được. Có thể dùng PDF tải lên hoặc PDF đã kết xuất từ Word. Hiển thị các trường bổ sung đã có, cho phép nhập tay và chỉ lưu gợi ý sau khi người lập kiểm tra.
- Xác định cấp duyệt theo đơn vị trên hồ sơ và người phụ trách trực tiếp trong cây phòng ban. Đơn vị độc lập có một cấp. Ở cấp trực tiếp, ưu tiên chỉ định riêng của HR cho nhân viên còn ở đơn vị lập hồ sơ. Người lập phụ trách cấp đó vẫn được tự ghi nhận. Đơn vị trực thuộc qua người phụ trách bộ phận rồi người phụ trách phòng cha. Báo rõ nếu thiếu người nhận, không suy từ chức danh. Từ thẩm định xét quyền chức năng. Đợt đồng duyệt cuối chỉ lấy Trưởng phòng ở nhánh người lập, không thêm Trưởng bộ phận.
- Quyền lập yêu cầu tài khoản gắn với nhân sự đang làm việc và có phòng công tác. Mã hồ sơ do ERP cấp. Lưu nháp cần tên hợp đồng, có giá trị thì phải kèm tiền tệ. Chỉ người lập đúng tài khoản và nhân sự còn quyền lập được sửa thông tin nháp.
- Sổ, kết quả tìm kiếm, số đếm và chi tiết cùng tuân thủ quyền đọc. Mục chờ xử lý chỉ tính lượt đang mở của đúng người, đúng vai trò, đợt và phiên bản. Người đã tham gia vẫn vào sổ để tra cứu sau khi hết quyền xử lý.

<a id="phien-ban-nghiep-vu"></a>

## Phiên bản nghiệp vụ

**Quy ước từ mốc 4.3 và 4.4.** Xem [ví dụ qua các đợt xử lý](../../docs/plans/CONTRACT-MANAGEMENT-CHECKLIST.md#phien-ban-nghiep-vu).

- **V0** là bản nhập ban đầu. Mỗi lần trình lại thành công với văn bản đã sửa, kể cả sau trả bổ sung, tăng một số V. Trình lại để giải trình mà giữ nguyên văn bản chỉ tăng đợt. Giữ tệp đã trình, ý kiến, vùng đánh dấu và kết luận theo đúng bản và đợt.
- Lưu nháp, ghi chú, đánh dấu, đề xuất chỉnh sửa và chuyển giữa các cấp thẩm định không làm thay đổi bản đã trình hay tăng số V. Số phiên bản không gắn cố định với tên bước.
- Chèn QR tra cứu hay QR nhân sự không tăng số V và không ghi đè tệp nguồn.
- **QR bản thương thảo.** Bản xem và bản tải xuống dùng cùng một mã ở góc trái dưới mỗi trang. Không in dòng chữ đỏ báo chưa ký. Khi quét, ERP kiểm tra quyền và mở đúng hồ sơ, ID phiên bản và ID tệp PDF. Bản thương thảo cũ vẫn mở đúng bản đó dù hồ sơ đã có bản mới. QR tra cứu không xác nhận chữ ký và không cấp quyền đọc.
- Khi người lập tải lại đúng bản PDF có QR do ERP xuất, giữ phiên bản và nguồn tương ứng. Có mã QR cũ trên tệp đã sửa vẫn phải thẩm định lại. Không đóng đè lên chữ ký, nội dung hay mã khác. Nếu không thể gắn QR an toàn, giữ nguyên tệp và thông báo cho người đọc.

**Sau khi chốt mức 1**

- Sau khi đủ kết luận thẩm định, người lập bấm **Xác nhận chỉnh sửa và xuất PDF** một lần cho toàn bộ chỉnh sửa. ERP tạo bản đi thương thảo từ đúng bản đã duyệt và tải PDF. Không mở vòng thẩm định mới cho lần xác nhận này. Nếu chỉ có trao đổi, dùng PDF hiện tại. Các quyết định đã kết thúc trên hồ sơ cũ vẫn thuộc lịch sử.
- Chỉ tăng một số V khi tạo thành công bản có thay đổi. Tệp nguồn, chữ ký và ghi chú cũ được bảo toàn. Với nguồn có trường chữ ký, chỉ cho phép tạo bản riêng chưa ký khi tách được dấu ký an toàn. Không chuyển chữ ký hoặc QR của chữ ký cũ sang bản mới. Nếu không xác định được vị trí, thay đổi chồng nhau, chữ mới không vừa hoặc không tách được dấu ký an toàn, báo lý do và dừng cả lần xuất. Không ghi nhận từng phần hay mở sửa tay.
- Khi đã chốt bản đi thương thảo, người lập có thể **Tải bản sau thương thảo** đã sửa bên ngoài ERP. Bên cạnh nút tải chỉ có một nút chuyển bước. Nếu chưa tải tệp mới hoặc tải lại đúng tệp hiện hành, **Chuyển duyệt đồng thời** gửi chính bản đi thương thảo tới bốn vai trò. Khi có tệp khác, **Gửi thẩm định lại** thay cho nút đồng duyệt. Quy tắc áp dụng cả khi lặp vòng thương thảo.
- **Ngoại lệ khi bị trả sửa.** Nếu một bên yêu cầu sửa khi thẩm định lại hoặc đồng duyệt, vẫn phải gửi thẩm định lại kể cả khi vừa chốt các đề xuất hoặc giữ nguyên số V.

## Phụ lục phát sinh sau khi hoàn thành

- Từ hợp đồng đã được Văn thư duyệt lưu, người dùng có thể lập nhiều phụ lục. Mỗi phụ lục phát sinh là một hợp đồng con, thực hiện đầy đủ PC01 với hồ sơ, phiên bản, ý kiến, lượt duyệt, ký và kết quả lưu riêng. Giữ nguyên hồ sơ và lịch sử của hợp đồng cha.
- Khi Văn thư duyệt lưu hợp đồng con, mở hợp đồng cha sẽ thấy liên kết đến phụ lục theo quyền đọc. Phụ lục ký kèm ngay từ lần trình hợp đồng gốc vẫn là tài liệu kèm phiên bản.
- Phạm vi phát triển về sau và các lựa chọn còn mở nằm trong [kế hoạch phụ lục](../../docs/plans/CONTRACT-MANAGEMENT-CHECKLIST.md#phụ-lục-hợp-đồng).

## Quyền đọc hợp đồng

- **Đọc toàn bộ hợp đồng** là quyền đọc cao nhất trong phạm vi công ty. Người có quyền này xem được cả các hợp đồng mình chưa tham gia. Quyền đọc không tự cấp quyền sửa, giao việc, thẩm định, duyệt hay ký.
- Người lập và người đã tham gia một hợp đồng được đọc toàn bộ hồ sơ đó qua mọi giai đoạn, gồm các phiên bản trước và sau khi tham gia, tệp đính kèm, ý kiến và hồ sơ đã lưu trữ. Áp dụng cùng một nguyên tắc đọc trong và sau quá trình xử lý.
- Khi bàn giao, kết thúc lượt hay hủy hồ sơ, người từng tham gia giữ quyền đọc. Quyền xử lý xét riêng theo người nhận, bước đang mở và quyền chức năng hiện tại. Có tên trong phòng ban chưa đủ để được xem hồ sơ.
- Lượt chung của KHĐT, Ban QLDA, Pháp chế và từng cấp Kế toán cho phép người nhận đủ quyền mở hồ sơ. Sau khi nhóm đóng, người chỉ mở xem mất quyền đọc tạm. Người đã ghi ý kiến, nhận đích danh, giao hoặc kết luận vẫn là người tham gia. Xét đúng cặp tài khoản và nhân sự khi thực hiện.
- Phiên bản dùng để xác định văn bản được thẩm định, bình luận, duyệt hoặc ký. Không phân quyền đọc theo phiên bản và không lập bảng phân quyền hợp đồng riêng.

## Luồng PC01

1. **Duyệt nội bộ khi trình.** Hồ sơ do [KHĐT](#duyet-noi-bo-khdt) lập đi theo hai cấp riêng. Với đơn vị khác, nhân viên trực thuộc phòng trình Trưởng phòng. Nhân viên thuộc bộ phận trình Trưởng bộ phận trước, sau đó đến Trưởng phòng. Có trang duyệt cho Trưởng bộ phận. Khi người lập chính là người phụ trách cấp duyệt liền sau, ghi nhận tự duyệt đúng cấp đó và chuyển tiếp. Trưởng bộ phận lập vẫn phải qua Trưởng phòng. Trưởng phòng lập chuyển sang Pháp chế. Không tự duyệt khi lưu nháp. Đây là yêu cầu riêng của PC01 khi trình, chưa thay đổi cách duyệt của tính năng khác.
2. **Thẩm định lần đầu.** Pháp chế kết luận, sau đó Kế toán trưởng kiểm tra và duyệt, rồi Trưởng phòng Kế toán duyệt. Mỗi cấp Kế toán gửi chung cho các tài khoản đủ quyền tương ứng trong công ty, không có giao việc. Quyết định hợp lệ đầu tiên kết thúc lượt chung của cấp đó. Một người có cả hai quyền được duyệt hai lần riêng biệt. Mỗi lần phải xác nhận theo vai trò đang mở, kể cả khi người lập kiêm vai trò đó. Khi đủ kết quả đúng phiên bản và đợt trình, chốt mức 1 trên chính bản đã duyệt và chuyển cho người lập thương thảo.
3. **Trả bổ sung trước chốt mức 1.** Trả người lập. Khi gửi lại, bắt đầu từ cấp duyệt nội bộ đầu tiên áp dụng cho người lập, kể cả khi chỉ giải trình. Giữ lịch sử và ý kiến của đợt trước.
4. **Thương thảo.** Dùng [bản đi thương thảo](#phien-ban-nghiep-vu) làm mốc so sánh. Thay đổi trong thương thảo hoặc yêu cầu sửa của đợt duyệt cuối phải qua Pháp chế, Kế toán hoặc cả hai thẩm định lại. Khi chọn cả hai, Pháp chế và Kế toán chạy song song. Kế toán trưởng đồng ý rồi mới chuyển Trưởng phòng Kế toán. Đủ các kết luận đã chọn thì trở về người lập. Chỉ lặp vòng khi có bản khác hoặc yêu cầu sửa còn hiệu lực. Nếu giữ nguyên và đã đủ kết luận, người lập chuyển duyệt đồng thời.
5. **Duyệt đồng thời.** Bốn vai trò cùng duyệt một phiên bản trong một đợt gồm Trưởng phòng của người lập và những người trực tiếp kết luận gần nhất ở ba vai trò Pháp chế, Kế toán trưởng, Trưởng phòng Kế toán. Trưởng bộ phận chỉ duyệt nội bộ. Nếu Trưởng phòng là người lập, tự ghi nhận đúng phần Trưởng phòng ở mỗi đợt. Người kiêm cả hai cấp Kế toán xác nhận hai lần riêng, mỗi lần đúng một vai trò. Chỉ chuyển cho người lập chờ ký nháy khi đủ **4/4**. Trong cả thẩm định lại và duyệt đồng thời, một người yêu cầu sửa phải nêu lý do. Hệ thống dừng đợt, đóng các lượt còn chờ, giữ lịch sử và trả về **thương thảo**. Phiếu cũ không tính vào đợt mới.
6. **Ký nháy và trình ký.** Người lập xác nhận trên ERP để ký nháy bằng QR nhân sự. Bản in sau ký nháy có ID tệp riêng, gắn với cùng ID phiên bản đã duyệt nếu nội dung giữ nguyên. QR hợp đồng đặt ở góc dưới bên trái mọi trang của bản in hợp đồng và từng tài liệu đính kèm. Bản số đã ký nháy chuyển ngay đến người lưu trữ. Bản giấy trình Tổng Giám đốc ký rồi chuyển Văn thư.
7. **Đối chiếu và kết thúc.** Thực hiện theo [đối chiếu bản ký](#đối-chiếu-bản-ký). Chỉ khi Văn thư duyệt lưu sau đối chiếu, bản số mới được lưu chính thức và hồ sơ mới hoàn thành.

<a id="duyet-noi-bo-khdt"></a>

## Duyệt nội bộ riêng của KHĐT

Hồ sơ do Phòng Kế hoạch Đầu tư lập đi qua hai cấp đầu theo quyền tại **Vai trò và phân quyền → Hợp đồng**. Người nhận cùng công ty phải có tài khoản hoạt động gắn nhân sự đang làm việc. Giữ lộ trình đã dùng ở lần trình đầu khi trả bổ sung, kể cả với hồ sơ cũ.

1. **Trưởng phòng KHĐT** theo quyền `KHDT_APPROVE`. Chỉ tự ghi nhận khi người lập vừa là người phụ trách KHĐT theo HR vừa có quyền cấp này.
2. **Ban Quản lý dự án** theo quyền `BQLDA_APPROVE`. Cần quyết định riêng, không gắn cứng tài khoản.

Tại mỗi cấp, mở lượt chung cho những người đủ quyền lúc giao. Nếu chưa có người nhận thì dừng tại bước hiện tại. Người quyết định hợp lệ đầu tiên đóng lượt nhóm. Xét lại quyền khi đọc và xử lý, không tự thêm người được cấp quyền sau khi đã mở lượt.

Sau khi cấp hai đồng ý, chuyển lần lượt tới Pháp chế, Kế toán trưởng và Trưởng phòng Kế toán. Khi trả bổ sung trước chốt mức 1, trình lại từ cấp đầu của KHĐT. Sau thương thảo, giữ ba lựa chọn thẩm định lại của PC01. Khi đồng duyệt, **Trưởng phòng của người lập** giữ phiếu quản lý theo quy tắc chung. Việc xử lý một trong hai cấp đầu không tự cấp phiếu này. Xem [HĐ-17 và hai quyền duyệt nội bộ](../../docs/plans/CONTRACT-MANAGEMENT-CHECKLIST.md#tham-dinh-khdt).

## Phân công thẩm định pháp chế

- Tách hai quyền **Thẩm định pháp chế** và **Giao việc thẩm định**. Xét quyền của tài khoản trong công ty, không yêu cầu người thẩm định thuộc một phòng cụ thể. Bước Trưởng phòng của người lập duyệt vẫn theo cơ cấu của người lập.
- Cùng gửi đến tất cả tài khoản đủ cả hai quyền. Mỗi người có thể trực tiếp kết luận hoặc giao đích danh cho người có quyền thẩm định. Một quyết định hợp lệ đầu tiên kết thúc cơ hội xử lý của những người còn lại trong lượt chung. Mở đọc trước không giữ chỗ. Người thực sự kết luận là người thẩm định của hợp đồng.
- Chỉ người đã giao còn đủ hai quyền Pháp chế được thu hồi hoặc giao lại khi chưa có kết luận. Thu hồi đưa lượt về chính người giao để tự thẩm định hoặc phân công lại. Người chỉ có quyền chuyên môn chưa được giao không mặc nhiên đọc được hợp đồng.
- Từ khi xác nhận giao, người nhận được đọc hồ sơ, đánh dấu, ghi ý kiến, yêu cầu người lập bổ sung và trực tiếp kết luận. Mỗi lượt chỉ một người có quyền kết luận cho Pháp chế. Khi hoàn tất thẩm định lần đầu, hồ sơ chuyển thẳng sang Kế toán. Người thực hiện thẩm định pháp chế tham gia duyệt đồng thời trước khi ký.

## Đối chiếu bản ký

- Văn thư nhận hợp đồng giấy đã ký. Văn thư hoặc Kế toán được phân công nhập bản quét. AI đối chiếu theo trang với đúng bản số đã ký nháy, liệt kê khác biệt và phần không đọc chắc chắn để Văn thư kiểm tra. Quyền nhập bản quét không tự cấp quyền duyệt lưu hoặc hủy.
- Khi AI phát hiện khác biệt, báo ngay qua chuông cho người kết luận Pháp chế, Kế toán trưởng và Trưởng phòng Kế toán đã tham gia đợt duyệt của bản đó. Mở thông báo vào báo cáo sai khác của đúng hợp đồng. Họ chỉ xem báo cáo và trao đổi trực tiếp với Văn thư bên ngoài ERP. Không tạo thêm lượt, không yêu cầu trả lời, xác nhận đã xem hoặc duyệt lại trên ERP.
- **Xác nhận lưu trữ** sau khi nhận giấy, đối chiếu và Văn thư quyết định lưu, kể cả khi các bên đã trao đổi và thống nhất tiếp tục lưu dù có khác biệt. AI không quyết định thay Văn thư.
- **Hợp đồng có thay đổi, cần kiểm tra** là thao tác của Văn thư để đưa hồ sơ sang **Chờ xác nhận lại**. Giữ cả hai bản và báo cáo. Văn thư vẫn giữ quyền xử lý, sau khi trao đổi chọn tiếp tục lưu hoặc hủy. Không chờ đủ lượt đọc thông báo.
- **Hủy bộ hợp đồng** giữ hồ sơ, các bản, tệp và lịch sử ở trạng thái **Đã hủy**. Nếu làm lại, lập hồ sơ mới từ đầu. Không mở lại hoặc ghi đè hồ sơ đã hủy.

Các tình huống cần thử, kỹ thuật và ngoại lệ còn mở nằm tại [plan Hợp đồng](../../docs/plans/CONTRACT-MANAGEMENT-CHECKLIST.md#các-quyết-định-trước-khi-triển-khai-pc01).
