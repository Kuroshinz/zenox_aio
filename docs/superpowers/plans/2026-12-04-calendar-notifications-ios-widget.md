# Zenox · Thông báo lịch và widget iPhone

## Hành vi đã chốt

- **Lịch hôm nay.** Người dùng bật bản tin sáng và chọn giờ nhận. Mặc định đề xuất 07:00 theo giờ thiết bị. Bản tin nêu số mục trong ngày và giờ của mục sắp tới. Chạm vào bản tin mở Lịch hôm nay.
- **Nhắc trước giờ.** Cho đặt nhiều mốc, chẳng hạn trước 10 phút, 30 phút hoặc 1 giờ. Hỗ trợ tắt nhắc cho từng mục và áp dụng cho các sự kiện, công việc có giờ và buổi tập đã xác nhận. Ý nghĩa của các mốc đã lưu trong `CalendarEvent.reminders` vẫn được giữ.
- **Hỏi khi lịch thay đổi.** Nếu một thay đổi sau lần đồng bộ đầu làm đổi giờ, đổi ngày hoặc hủy một mục sắp tới, hiện thông tin cũ và mới cùng hai lựa chọn **Xem và sửa** và **Giữ lịch hiện tại**. Nếu một sự kiện mới hay thay đổi do người dùng thực hiện làm chồng giờ với mục khác, hỏi người dùng có muốn xếp lại mục bị ảnh hưởng. Chạm **Xem và sửa** mở các mục bị ảnh hưởng và gợi ý khung trống nếu có. Chỉ ghi lịch sau khi người dùng xác nhận. Với thay đổi đến từ đồng bộ, **Giữ lịch hiện tại** giữ dữ liệu mới đã đồng bộ; nó không hoàn tác thay đổi ở nguồn.
- **Widget iOS.** Màn hình chính hiện vài mục sắp tới của hôm nay. Màn hình khóa hiện giờ của mục tiếp theo và số mục còn lại. Mặc định ẩn tên trên Màn hình khóa. Chạm widget mở Lịch Zenox.

## Thứ tự triển khai

### 1. Cài đặt và quy tắc thông báo

- Thêm mục **Thông báo lịch** trong cài đặt. Lưu theo tài khoản các tùy chọn bản tin sáng, giờ nhận, mốc nhắc mặc định, thông báo thay đổi và ẩn tên trên màn hình khóa. Xin quyền sau khi người dùng chọn bật trên thiết bị đó.
- Chuẩn hóa nguồn dữ liệu từ Lịch Zenox gồm sự kiện, công việc có giờ và giờ tập đã xác nhận. Các mục cả ngày đi vào bản tin, còn nhắc trước giờ dùng những mục có giờ cụ thể. Tách nhắc giờ tập khỏi thông báo đồng hồ nghỉ đang dùng trong `src/utils/nativeBridge.ts`.
- Tạo lớp tính nhắc theo ngày, giờ, ID, lần lặp và mốc báo. Khi đổi hoặc xóa lịch, thay thế hoặc hủy báo cũ. Khi đăng xuất, đổi tài khoản hoặc tắt thông báo, dọn thông báo chờ và nội dung riêng của tài khoản.

### 2. Phát hiện lịch đổi và cho người dùng quyết định

- So sánh các mục trong lịch trước và sau khi cập nhật hoặc đồng bộ thành công. Dùng dữ liệu tải lần đầu làm mốc. Nhóm các thay đổi kéo theo nhau trong cùng một lần đồng bộ. Chỉ báo một lần cho mỗi thay đổi thực tế và áp dụng riêng cho lần xuất hiện của sự kiện lặp.
- Đưa nút **Xem và sửa** vào thông báo trong ứng dụng. Hiển thị giờ cũ, giờ mới và mục trùng. Tái sử dụng logic tìm giờ trống hiện có, giữ đủ thời lượng, kiểm tra xung đột lần nữa trước khi lưu. **Giữ lịch hiện tại** đóng đề xuất và giữ lịch đang có.
- Trên iPhone, chạm thông báo hệ thống mở đúng màn hình xem thay đổi. Với bản dùng thông báo cục bộ, các thay đổi từ thiết bị khác được phát hiện ở lần Zenox nhận được dữ liệu mới. Gửi ngay khi app đóng là phần tích hợp gửi thông báo từ máy chủ.

### 3. Thông báo hệ thống trên iPhone

- Dùng bộ thông báo cục bộ đã tích hợp với Capacitor để đặt trước các mốc nhắc và bản tin trong một khoảng ngày gần. Lập lịch lại khi app mở, bắt đầu đồng bộ hoặc nhận thay đổi đã xác nhận. Kiểm thử đổi múi giờ, mốc trước giờ rơi vào ngày hôm trước, lịch lặp và việc mở thông báo khi app đang đóng.
- Nếu ưu tiên Zenox cài từ Safari, làm nhánh Web Push riêng. Cần lưu đăng ký theo thiết bị, có bộ gửi phía máy chủ và thêm xử lý nhận thông báo cho `public/sw.js`. Kiểm tra hủy đăng ký, đổi tài khoản và chạm để mở đúng ngày.

### 4. Widget Màn hình chính và Màn hình khóa

- Thêm extension WidgetKit/SwiftUI trong `ios/App`. App ghi một bản tóm tắt lịch qua vùng chia sẻ App Group. Chỉ lưu dữ liệu cần hiển thị, kèm ngày, múi giờ và lựa chọn ẩn tên. Dọn dữ liệu widget khi đăng xuất.
- Widget dựng mốc hiển thị cho các giờ sự kiện và đầu ngày mới; yêu cầu tải lại khi dữ liệu được cập nhật. Kiểm thử trạng thái trống, quyền và dữ liệu cũ, chuyển ngày, chạm để mở Lịch, và hai chế độ hiển thị tên.
- Xác minh cấu hình ký app và extension hỗ trợ App Groups trên iPhone thật. Workflow hiện có tạo IPA không ký, nên khả năng widget đọc dữ liệu sau khi cài cần được kiểm tra ở bước này.

## Kiểm tra nghiệm thu

| Tình huống | Kết quả |
| --- | --- |
| Có lịch ngày hôm nay | Nhận một bản tin đúng giờ đã chọn, mở đúng ngày khi chạm |
| Dời một sự kiện có nhắc 30 phút | Mốc báo cũ được hủy, mốc mới tính theo giờ mới |
| Đồng bộ làm trùng một buổi học với buổi tập | Zenox báo chỗ trùng và hỏi có muốn sửa, chờ xác nhận trước khi dời bất kỳ buổi nào |
| Người dùng chọn giữ lịch hoặc đồng bộ lại cùng dữ liệu | Giữ lịch đang có và không gửi lặp thông báo cho thay đổi đó |
| Widget trên Màn hình khóa | Hiện giờ mục tiếp theo, mặc định ẩn tên, chạm mở Lịch |
| Đổi tài khoản hoặc tắt thông báo | Dữ liệu riêng của tài khoản cũ không xuất hiện qua thông báo hay widget |

## Tài liệu nền tảng

- [Apple · Lập lịch thông báo cục bộ](https://developer.apple.com/documentation/usernotifications/scheduling-a-notification-locally-from-your-app)
- [Apple · WidgetKit và cập nhật widget](https://developer.apple.com/documentation/widgetkit/keeping-a-widget-up-to-date)
- [Apple · Cấu hình App Groups](https://developer.apple.com/documentation/xcode/configuring-app-groups)
- [WebKit · Web Push cho app web trên iOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
