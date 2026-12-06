# Zenox · Liquid Glass, trải nghiệm điện thoại và hoạt động nền

**Mục tiêu** — Lịch dễ xem và thao tác bằng một tay, hiệu ứng phản hồi mượt khi cuộn hoặc chạm, và lời nhắc hoặc đồng hồ vẫn hoạt động đúng khi người dùng chuyển sang ứng dụng khác.

Xem cùng [kế hoạch thông báo lịch và widget iPhone](./2026-12-04-calendar-notifications-ios-widget.md). Zenox hiện có hiệu ứng kính, các thành phần shader, hỗ trợ giảm chuyển động ở một số màn hình và phần cầu nối Capacitor cho app iOS. Kế hoạch này ưu tiên tối ưu những thành phần đang dùng trước khi thêm hiệu ứng mới.

## 1. Đo và tối ưu luồng trên điện thoại

- [ ] Đo baseline trên một iPhone phổ thông hoặc đời cũ và một iPhone chạy iOS 26. Dùng cùng một bộ lịch mẫu gồm lịch dày, sự kiện lặp, công việc và giờ tập, rồi ghi thời gian mở Lịch, tốc độ dựng khung hình khi cuộn hoặc kéo, và mức sử dụng CPU khi không tương tác.
- [ ] Tập trung vào ba luồng hay dùng: mở **Hôm nay**, kéo hoặc chỉnh giờ một sự kiện, và mở hộp thoại để tạo hay sửa mục. Giảm các lần dựng lại không cần thiết ở lưới lịch và chỉ cập nhật bóng kéo, vị trí và độ trong trong phạm vi cần thiết.
- [ ] Dùng `transform` và `opacity` cho chuyển động ngắn. Tránh thay đổi blur theo từng khung hình. Giảm độ phân giải canvas trên điện thoại, chỉ tải và chạy shader khi thực sự nhìn thấy, dừng vòng vẽ và timer giao diện khi tài liệu bị ẩn. Tránh tự bật lại hiệu ứng nếu người dùng đã chọn chế độ nhẹ.

## 2. Liquid Glass theo ngôn ngữ thiết kế của Zenox

- [ ] Áp dụng kính trong cho thanh điều hướng dưới, thanh thao tác Lịch, nút thêm nhanh và bảng trượt. Giữ nền đọc ổn định và đủ tương phản ở lưới giờ, ô nhập liệu và nội dung dài.
- [ ] Cho thanh điều hướng thay đổi độ trong và độ nổi theo nội dung đang cuộn. Khi chạm, mở bảng hoặc chuyển ngày, phản hồi bằng chuyển động ngắn và nhất quán. Trên app iOS 26, dùng Liquid Glass hệ thống cho phần bề mặt native được mở rộng. Phần giao diện React dùng CSS nhẹ với nhận diện riêng của Zenox.
- [ ] Giữ hỗ trợ iOS cũ theo mức hiện tại của dự án. Bổ sung chế độ **Tự động / Giảm hiệu ứng**, hỗ trợ cài đặt giảm chuyển động và giảm độ trong khi nền tảng cung cấp. Rà tương phản ở chế độ sáng và tối, cỡ chữ lớn, bàn phím và vùng an toàn quanh tai thỏ, Dynamic Island và thanh Home.

## 3. Thao tác nhanh khi đang dùng điện thoại

- [ ] Thêm lối vào **Hôm nay**, **Thêm nhanh** và **Lập kế hoạch** trong tầm ngón tay cái. Bảng xem mục tiếp theo có các thao tác theo loại mục: xem chi tiết, đánh dấu việc đã xong, mở buổi tập, hoặc dời giờ sau khi xác nhận.
- [ ] Cho đổi ngày và mở chi tiết từ lịch bằng thao tác chạm rõ ràng. Duy trì nút thay thế cho thao tác vuốt. Thử kéo lịch một tay, thao tác khi bàn phím mở và quay lại đúng ngày đang xem sau khi chuyển app.
- [ ] Giữ đề xuất lịch thay đổi gắn với thông báo. Khi phát hiện thay đổi, mở thông tin cũ/mới và hỏi **Xem và sửa** hoặc **Giữ lịch hiện tại**. Quay lại sau khi chuyển app vẫn giữ bản nháp chỉnh sửa, đồng thời kiểm tra lại xung đột trước khi lưu.

## 4. Hoạt động nền theo từng chức năng

| Nhu cầu | Cách triển khai |
| --- | --- |
| Báo lịch hôm nay và nhắc trước giờ | Đăng ký thông báo cục bộ với iOS từ các mốc đã lưu. Khi đổi giờ hoặc xóa lịch, hủy hoặc thay báo cũ sau khi dữ liệu đến thiết bị. |
| Đồng bộ khi người dùng đang dùng app khác | Thử `BGAppRefreshTask` cho các đợt đồng bộ ngắn khi hệ thống cho phép. Gom yêu cầu, giới hạn số lần thử, lưu thời điểm đồng bộ gần nhất và làm mới khi app mở lại. |
| Pomodoro và nghỉ giữa hiệp | Lưu thời điểm kết thúc thay vì dựa vào vòng đếm JavaScript. Khi khóa màn hình, dùng lời nhắc hệ thống cho mốc kết thúc. Khi mở lại, tính số giây còn lại từ thời gian thực. |
| Màn hình khóa và Dynamic Island | Widget hiển thị lịch sắp tới. Thử Live Activities cho một phiên Pomodoro hoặc đồng hồ nghỉ đang chạy trên thiết bị hỗ trợ. Bắt đầu khi người dùng chủ động mở phiên và kết thúc khi phiên dừng hoặc hết giờ. |
| Báo thay đổi từ thiết bị khác khi app đã đóng | Dùng thông báo từ máy chủ nếu triển khai đồng bộ chủ động. Mốc đã đặt trước và đồng bộ nền định kỳ không thay cho cơ chế phát hiện tức thời. |

Khi app chuyển nền, lưu bản nháp theo tài khoản, dừng hiệu ứng đang vẽ và để hệ thống đảm nhận các mốc thông báo. Khi app trở lại, khôi phục ngày đang xem, cập nhật đồng hồ và lấy thay đổi mới. Khi đổi tài khoản, xóa widget snapshot, lịch báo chờ và phiên đang hiển thị của tài khoản cũ. Các hạng mục widget và Live Activities cần bản app iOS có extension và kiểm tra ký trên thiết bị.

## Thứ tự phát hành và tiêu chí kiểm chứng

| Bản | Công việc | Kiểm chứng |
| --- | --- | --- |
| **1 · Lịch mobile nhẹ và mượt** | Đo baseline, giảm shader và blur thừa, nâng thanh điều hướng, bảng Hôm nay và thêm nhanh | So sánh trước/sau các lượt cuộn, kéo và mở lịch trên cùng thiết bị. Kiểm tra chế độ nhẹ, cỡ chữ lớn và chế độ sáng/tối. |
| **2 · Nhắc và tiếp tục khi khóa máy** | Bản tin sáng, nhắc trước giờ, cảnh báo lịch đổi, phục hồi nháp và đồng hồ | Khóa máy giữa phiên, mở lại thấy thời gian đúng. Dời lịch hủy báo cũ. Lịch xung đột chỉ đổi sau xác nhận. |
| **3 · Widget, Dynamic Island và đồng bộ nền** | Widget lịch, Live Activities cho phiên đang chạy và đồng bộ ngắn theo lịch hệ thống | Kiểm tra ký extension, widget trên Màn hình chính và Màn hình khóa, thiết bị có hoặc không có Dynamic Island, chế độ tiết kiệm pin, ngoại tuyến và đổi tài khoản. |

Mục tiêu đo ban đầu là giữ phần lớn khung hình dưới 16,7 ms trong luồng cuộn và kéo trên thiết bị thử ở 60 Hz. Ghi kết quả thực tế trước khi đưa ra cam kết. Kiểm tra riêng việc hệ thống tạm ngưng app, giết tiến trình và người dùng mở lại, vì iOS quyết định thời điểm chạy tác vụ nền.

## Tài liệu nền tảng

- [Apple · Liquid Glass cho SwiftUI](https://developer.apple.com/documentation/swiftui/applying-liquid-glass-to-custom-views)
- [Apple · Background Tasks](https://developer.apple.com/documentation/uikit/using-background-tasks-to-update-your-app)
- [Apple · Live Activities](https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities)
