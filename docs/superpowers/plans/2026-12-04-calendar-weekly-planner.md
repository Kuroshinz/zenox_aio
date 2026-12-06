# Zenox · Kế hoạch nâng cấp Lịch

**Ưu tiên bản tiếp theo** — Lập kế hoạch cho công việc, học tập và việc cá nhân ngay từ Lịch Zenox.

## Hiện trạng

Zenox đã cảnh báo trùng giờ và gợi ý khung trống cho một sự kiện. Phần Tập luyện đã cho xem trước và xác nhận lịch cả tuần. Phần Công việc có mức ưu tiên và hạn chót, nhưng mục lịch của công việc vẫn lấy ngày từ `TaskItem.dueDate`. Ví dụ, kéo một công việc từ thứ Tư sang thứ Hai có thể đổi luôn hạn chót. Cần tách hai ngày này trước khi thêm tính năng xếp nhiều việc cùng lúc.

## Luồng bản đầu

1. Từ thanh công cụ Lịch, mở **Lập kế hoạch** cho tuần đang xem. Có thể giới hạn đề xuất trong hôm nay.
2. Chọn các việc chưa hoàn thành và chưa có giờ, thời lượng từng việc và thời gian bạn có thể làm. Đề xuất ban đầu dùng 30 phút cho việc chưa có ước lượng. Người dùng có thể đổi giá trị này trước khi xếp.
3. Zenox ưu tiên công việc đến hạn sớm, rồi đến mức ưu tiên. Khung được đề xuất nằm trong thời gian còn lại, tránh sự kiện có giờ, khung tập đã xác nhận và Kỳ nghỉ. Các khung vừa đề xuất cũng chặn nhau.
4. Xem trước lý do chọn giờ, đổi khung hoặc bỏ chọn từng việc. Nếu thiếu chỗ trước hạn, dòng đó hiện lý do. Các việc đã quá hạn chỉ được xếp sau hạn khi người dùng bật tùy chọn riêng và kết quả được đánh dấu.
5. Bấm **Áp dụng lịch** để cập nhật các việc hợp lệ. Zenox kiểm tra lại lịch mới nhất trước khi lưu. Nếu có xung đột mới, đánh dấu các dòng liên quan để người dùng duyệt lại.

## Thứ tự triển khai

### 1. Tách hạn chót khỏi ngày làm

- [ ] Bổ sung `scheduledDate?: string | null` vào `src/types/productivity.ts`. Nếu trường chưa tồn tại và việc đã có giờ, dùng `dueDate` khi dựng mục lịch cũ. Giá trị `null` biểu thị người dùng đã bỏ giờ trên lịch. Bảo toàn ý nghĩa của hai trạng thái khi lưu và đồng bộ.
- [ ] Tạo helper xác định ngày hiển thị trong `src/utils/productivityUtils.ts`. Dùng helper trong Lịch, Công việc, phần chi tiết và các thao tác mở công việc trên lịch. Các bộ lọc hạn và cảnh báo quá hạn tiếp tục dùng `dueDate`.
- [ ] Rà các đường ghi ở `src/App.tsx`, `src/hooks/useCalendarDnD.ts`, `src/hooks/useProductivityStore.ts` và `src/components/productivity/TasksGoalsView.tsx`. Khi kéo hoặc dời giờ trên lịch, chỉ đổi ngày làm và giờ. Khi người dùng sửa hạn trong phần Công việc, giữ ngày làm. Với việc cũ đang dùng hạn làm ngày hiển thị, lưu ngày hiển thị cũ vào `scheduledDate` trước khi sửa hạn. Công việc mới tạo từ một khung giờ lưu ngày làm, với hạn chót tùy chọn.
- [ ] Kiểm thử đọc công việc cũ, kéo sang ngày khác mà hạn giữ nguyên, chỉnh hạn mà khung giờ giữ nguyên, bỏ lịch rồi tải lại, và dữ liệu đồng bộ có trường mới. Lưu theo tài khoản hiện có.

### 2. Thêm bộ đề xuất cho nhiều công việc

- [ ] Tạo `src/utils/calendarTaskPlanner.ts` với hai hàm thuần `suggestTaskPlacements(input)` và `validateTaskPlacements(input, placements)`. Hàm nhận danh sách việc, khoảng ngày, giờ khả dụng, lịch bận và thời điểm hiện tại. Kết quả gồm khung hoặc lý do chưa xếp cho từng việc.
- [ ] Tận dụng quy tắc giờ bận của Xếp lịch tuần và các tiện ích lịch hiện có. Tính cả sự kiện lặp, sự kiện kéo qua nửa đêm, việc đã có khung và buổi tập xác nhận. Lấy dữ liệu lịch trước khi người dùng ẩn danh mục trên giao diện. Sự kiện cả ngày thông thường dùng để tham khảo, còn Kỳ nghỉ chặn cả ngày.
- [ ] Bản đầu mỗi việc có một khung liên tục trong cùng ngày. Giữ đủ thời lượng. Nếu sát cuối ngày, chỉ đề xuất khung còn đủ chỗ trước khi hết ngày. Xếp trong phạm vi tuần và trước hoặc trong ngày đến hạn khi có hạn. Việc không có hạn đứng sau việc có hạn. Nếu trùng thứ tự, dùng mức ưu tiên, rồi thứ tự tạo để kết quả ổn định.
- [ ] Kiểm thử lịch kín, hai khoảng trống ngắn hơn thời lượng, việc cùng hạn nhưng khác ưu tiên, lịch bận qua đêm, ngày nghỉ và lịch bận mới sau khi tạo đề xuất.

### 3. Nối luồng xem trước vào Lịch

- [ ] Bổ sung nút **Lập kế hoạch** trong `src/components/CalendarActionBar.tsx`. Tạo `src/components/CalendarTaskPlannerDialog.tsx` để chọn việc, chỉnh ngày và giờ rảnh, xem giờ đề xuất, đổi từng dòng và áp dụng. Dùng nhãn tiếng Việt và tiếng Anh theo cài đặt của ứng dụng.
- [ ] Nối hộp thoại qua `src/App.tsx`. Khi áp dụng, đọc lại cả lịch bận và trạng thái công việc của tài khoản hiện tại. Cập nhật các khung hợp lệ trong một lần ghi vào store. Nếu một dòng đã duyệt bị xung đột hoặc việc được sửa ở nơi khác, yêu cầu duyệt lại trước khi ghi.
- [ ] Hiển thị khung đã lưu bằng mục lịch dẫn xuất của công việc với ID cũ. Người dùng thấy cùng một việc trong Lịch và Công việc. Đóng hộp thoại trước khi áp dụng giữ nguyên lịch đã lưu.
- [ ] Kiểm tra trên web ở màn hình máy tính và điện thoại. Chạy `npm test`, `npm run lint` và `npm run build`. Rà kỹ hai luồng hiện có là kéo thả lịch và Xếp lịch tuần của Tập luyện.

### 4. Nâng cấp sau khi bản đầu ổn định

- [ ] **Xếp lại khi lịch thay đổi.** Phát hiện công việc bị sự kiện mới chồng giờ và đề xuất lịch thay thế để người dùng xác nhận.
- [ ] **Giờ ưu tiên theo thứ.** Lưu khung làm việc, học tập hoặc nghỉ cho từng ngày, dùng lại khi lập kế hoạch tuần mới.
- [ ] **Chia việc dài.** Cho phép người dùng chọn chia một việc thành nhiều khung và đặt độ dài tối thiểu mỗi khung.

## Tiêu chí nghiệm thu bản đầu

| Tình huống | Kết quả |
| --- | --- |
| Việc hạn thứ Sáu được xếp thứ Tư rồi kéo sang thứ Năm | Lịch hiện thứ Năm. Hạn vẫn là thứ Sáu. |
| Có 3 việc nhưng chỉ đủ chỗ cho 2 | Lịch đề xuất 2 việc theo thứ tự ưu tiên, nêu lý do việc còn lại chưa xếp và cho áp dụng 2 việc. |
| Một khung trống trùng với giờ tập đã xác nhận | Zenox đề xuất giờ khác hoặc báo thiếu chỗ. |
| Còn 30 phút cuối ngày cho công việc 45 phút | Zenox giữ nguyên 45 phút và báo thiếu khung trong ngày đó. |
| Có sự kiện mới sau khi mở bản xem trước | Zenox đánh dấu xung đột và chờ duyệt lại trước khi ghi. |
| Một việc quá hạn hoặc từ dữ liệu cũ | Việc quá hạn cần cho phép xếp trễ. Việc cũ vẫn hiện ở giờ đã lưu trước khi nâng cấp. |
| Hai việc trùng tên, tải lại hoặc đổi tài khoản | Mỗi việc giữ ID riêng. Giờ đã lưu hiển thị lại đúng tài khoản. |

## Phạm vi phát hành

Bản đầu lưu lịch công việc vào Zenox. Sự kiện Google Calendar đã hiện trong Zenox được dùng để xác định giờ bận. Đồng bộ ngược các khung công việc và xếp lại tự động thuộc các bản sau.
