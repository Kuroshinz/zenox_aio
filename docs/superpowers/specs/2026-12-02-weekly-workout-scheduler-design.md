# Zenox · Đề xuất lịch tập theo tuần

## Mục tiêu

Người dùng đã có giáo án có thể xếp các buổi tập vào tuần đang xem trong một lượt. Zenox dùng lịch bận hiện có để đề xuất ngày giờ, giải thích đề xuất và cho người dùng chỉnh trước khi lưu. Phạm vi bản đầu là tuần này hoặc các tuần tương lai. Xếp bù tự động và đồng bộ thay đổi sang Google Calendar sẽ được xem xét riêng.

## Các hướng đã cân nhắc

| Hướng | Đánh đổi |
| --- | --- |
| Gợi ý từng buổi | Dễ chỉnh từng buổi, người dùng cần lặp lại nhiều lần để xếp cả tuần. |
| Xếp cả tuần rồi duyệt | Cần tính các buổi cùng lúc để tránh chồng nhau. Người dùng xem được lịch đầy đủ trước khi lưu. |
| Tự xếp lại khi lịch thay đổi | Giảm thao tác về lâu dài, cần cơ chế theo dõi sự kiện và xử lý các thay đổi người dùng đã duyệt. |

Người dùng đã chọn hướng xếp cả tuần rồi duyệt. Các quy tắc dưới đây là đề xuất của Codex để duyệt trước khi triển khai.

## Luồng sử dụng

1. Mở **Xếp lịch tuần** từ phần Tập luyện. Tuần đang xem là tuần mặc định. Xếp tối đa số buổi chưa hoàn thành trong giáo án của tuần đó. Người dùng chọn những buổi muốn xếp và có thể giữ một buổi ở ngày hiện tại.
2. Chọn ngày có thể tập, khung giờ bắt đầu và kết thúc, và thời lượng cho mỗi buổi. Mặc định dùng 75 phút từ luồng lịch tập hiện có. Ngày thường tập của giáo án là ưu tiên, giờ trong lịch đã xác nhận là mốc tham chiếu. Nếu chưa có giờ xác nhận, ưu tiên 17:30 hoặc khung hợp lệ gần nhất. Khung giờ dùng ngày giờ cục bộ đang hiển thị trong Zenox.
3. Xem bản đề xuất theo thứ tự giáo án. Mỗi buổi hiện ngày giờ, lý do chọn hoặc lý do chưa xếp được. Người dùng có thể đổi sang một khung hợp lệ khác hoặc bỏ chọn buổi đó. Thay đổi một buổi cập nhật kiểm tra trùng lịch của các buổi còn lại.
4. **Lưu lịch tuần** ghi các buổi đã chọn và có khung hợp lệ. Nếu còn buổi chưa xếp được, nút lưu nêu rõ số buổi sẽ lưu và số buổi vẫn chờ xếp. Mở lại tuần hiển thị các khung đã lưu. Mở công cụ rồi đóng hoặc tải lại trang trước khi lưu giữ nguyên lịch đã xác nhận.

## Quy tắc xếp lịch

- Tuần từ thứ Hai đến Chủ nhật. Buổi đã hoàn thành và các khung giờ đã qua của tuần hiện tại không được xếp lại. Buổi đã lỡ còn có thể chọn để tìm khung còn lại trong tuần. Một buổi đang ghi tạ được giữ ở ngày của bản nháp.
- Chỉ chọn khung nằm trọn trong khoảng người dùng cho phép và trong cùng ngày. Giữ đủ thời lượng. Tránh kỳ nghỉ, mục lịch bận theo giờ và các buổi tập đã giữ lại. Mô hình lịch hiện tại không có trạng thái bận/rảnh riêng cho sự kiện cả ngày, nên các mục cả ngày chỉ dùng để tham khảo, còn chế độ Kỳ nghỉ chặn toàn bộ ngày.
- Giữ thứ tự giáo án là điều kiện bắt buộc, kể cả khi đổi thứ tự có thể xếp được nhiều buổi hơn. Trong các phương án giữ đúng thứ tự, ưu tiên phương án xếp được nhiều buổi nhất, sau đó ưu tiên ngày đang lên lịch rồi giờ gần khung mong muốn nhất. Kết quả giống nhau khi dữ liệu đầu vào giống nhau. Buổi chưa tìm được chỗ có lý do cụ thể, chẳng hạn hết khung đủ dài hoặc ngày cố định đã kín.
- Buổi có giờ đã xác nhận và bị bỏ chọn, hoặc chưa tìm được khung thay thế hợp lệ, giữ giờ cũ. Giờ cũ tiếp tục chặn các đề xuất khác cho đến khi có khung thay thế hợp lệ được duyệt trong cùng lần lưu.
- Kiểm tra lại khi bấm lưu. Nếu lịch học, việc làm, lịch tập hoặc dữ liệu hoàn thành thay đổi trong lúc xem đề xuất, giữ nguyên lịch đã lưu và yêu cầu người dùng xem lại các dòng bị ảnh hưởng.

## Dữ liệu và tích hợp

- Dùng cặp mã giáo án và ngày thứ Hai của tuần làm định danh của một lần tập. Hai buổi trùng tên vẫn là hai mục riêng. Mỗi buổi đã duyệt có ngày, giờ bắt đầu và thời lượng. Lưu theo tài khoản cùng dữ liệu giáo án hiện có, với một lần cập nhật toàn bộ các buổi đã duyệt.
- Mở rộng dữ liệu ngoại lệ theo tuần đang dùng cho `weekMoves`, có cách đọc tương thích với ngoại lệ cũ chỉ có ngày. Nếu một buổi đã có giờ xác nhận được dời bằng thao tác thủ công hiện tại, bỏ giờ xác nhận cũ và cập nhật ngày mới. Khi xác nhận lại cùng một buổi, cập nhật đúng mục cũ.
- Lịch tập và Lịch Zenox đọc cùng dữ liệu. Lịch Zenox hiển thị các buổi đã xếp cho cả tuần hiện tại và tuần tương lai đã lưu. Buổi đã xác nhận có một mục lịch với mã ổn định và thay thế mục hiển thị mặc định của chính buổi đó. Các mục lịch độc lập đã tạo qua chức năng xuất cũ được tính là lịch bận. Giai đoạn này không ghép chúng theo tên hay chỉnh sửa sự kiện đã gửi sang Google Calendar.
- Lịch sử tạ, reps, RIR và cách ghi hoàn thành tiếp tục dựa vào mã giáo án và ngày tập. Bản cập nhật dùng các dữ liệu này để xác định buổi có thể xếp. Không tự sửa bài tập, mức tạ hay số hiệp.
- Có thể tái sử dụng công cụ kiểm tra trùng giờ hiện có. Người triển khai quyết định thuật toán tìm khung, hình thức trình bày và dữ liệu tùy chọn của biểu mẫu. Google Calendar chỉ là nguồn giờ bận nếu sự kiện đã hiện trong Zenox.

## Tiêu chí nghiệm thu

| Tình huống | Kết quả mong đợi |
| --- | --- |
| Có ba buổi và một tối đã bận | Đề xuất tránh giờ bận và giữ thứ tự các buổi được xếp. |
| Chỉ còn hai khung phù hợp cho ba buổi | Đề xuất hai buổi, giải thích buổi còn lại và nêu rõ số buổi sẽ lưu. |
| Có buổi đã tập, buổi đang ghi tạ hoặc ngày cố định | Ngày của các buổi đã tập và đang ghi được giữ. Buổi có ngày cố định chỉ tìm giờ trong ngày đó. |
| Hai buổi cùng tên nằm trong một ngày | Hai buổi hiện riêng trên lịch, không trùng giờ. Lưu lại một buổi cập nhật đúng mục. |
| Có lịch bận mới sau khi mở đề xuất | Zenox đánh dấu các dòng xung đột và yêu cầu duyệt lại trước khi lưu bất kỳ thay đổi nào. |
| Tải lại, xem tuần tương lai hoặc mở giáo án cũ | Giờ đã duyệt vẫn hiện đúng, ngoại lệ cũ chỉ có ngày vẫn đọc được. Dữ liệu tài khoản khác không xuất hiện. |
| Khung còn lại ngắn hơn thời lượng | Buổi được báo chưa xếp và thời lượng vẫn giữ nguyên. |
| Bỏ chọn một buổi đã lưu | Giờ cũ của buổi đó vẫn chặn các đề xuất khác. |
