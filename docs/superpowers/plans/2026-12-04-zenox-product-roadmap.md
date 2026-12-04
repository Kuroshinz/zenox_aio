# Roadmap cải tiến Zenox

## Phạm vi tham chiếu

| Nguồn | Mẫu chức năng dùng để đối chiếu | Giới hạn xác minh |
| --- | --- | --- |
| [Tracked](https://www.tracked.gg/) và [changelog](https://www.tracked.gg/changelog) | Ghi từng hiệp, nhịp nghỉ, tiếp tục buổi tập, lịch sử theo bài và biểu đồ tiến bộ. | Đã đối chiếu tài liệu công khai. Chi tiết thao tác trong dashboard đăng nhập chưa được xác minh trực tiếp trong phiên này. |
| [CTG](https://ctg-web.hoanglongdt.workers.dev/me/app/) | Dùng luồng hồ sơ → tạo lộ trình → thực hiện → check-in mà người dùng đã chọn làm hướng sản phẩm. | Kế hoạch dựa trên yêu cầu đã chốt và các module CTG đang có trong Zenox. Màn hình đăng nhập của CTG cần đối chiếu bổ sung trước khi khẳng định hành vi cụ thể. |
| [Cronometer](https://cronometer.com/features/) và [bữa ăn, công thức](https://cronometer.com/features/custom-meals-and-recipes.html) | Nhật ký theo bữa, lưu bữa thường dùng, khẩu phần linh hoạt, nguồn dữ liệu và vi chất. | Đã đối chiếu tài liệu công khai. Cần đánh giá riêng nguồn dữ liệu thực phẩm và quyền sử dụng trước khi tích hợp dữ liệu bên ngoài. |

## Thứ tự phát hành

| Ưu tiên | Phần nâng cấp | Hiện trạng và đầu việc | Tiêu chí nghiệm thu |
| --- | --- | --- | --- |
| **P0 · Landing và trải nghiệm đầu tiên** | Giới thiệu đúng các luồng chính của Zenox | Thiết kế lại landing theo nhịp thị giác của video, làm rõ Lộ trình, Tập luyện, Dinh dưỡng và Lịch. Dùng nội dung minh họa ghi nhãn rõ. Nút chính đi qua luồng đăng nhập và mở workspace đang có. | Trên điện thoại và máy tính, người dùng mở đúng mục từ điều hướng và đăng nhập bằng CTA chính. Mọi dữ liệu minh họa được nhận diện là mẫu. |
| **P1 · Tập luyện** | Xem và so sánh lịch sử của từng bài | Zenox đã ghi kg, reps, RIR, có lịch sử theo hiệp, đồng hồ nghỉ và buổi đang tập lưu trên thiết bị. Bổ sung trang lịch sử theo tháng, tìm theo bài và giáo án, so sánh 4/8/12 tuần, cho mở lại dữ liệu gốc của từng buổi. Phân biệt hiệp chính, khởi động, buổi chỉ điểm danh và hiệp 0 kg. | Nhấn Bench Press xem đúng các buổi có bài đó. Buổi điểm danh không làm tăng tải tập hay kỷ lục. Có trạng thái dữ liệu thưa và giữ lịch sử cũ. |
| **P2 · Lộ trình và tiến độ** | Khép kín vòng lặp hồ sơ, giai đoạn, check-in | Zenox đã có tạo lộ trình theo giai đoạn, hồ sơ, check-in và xuất lịch. Cho xem trước lịch, mốc và mục tiêu của từng giai đoạn, giải thích dữ liệu đầu vào như số tháng tập, lịch rảnh và số đo hiện tại. Sau check-in, hiển thị tiến độ thực tế cạnh mốc dự kiến và tạo bản đề xuất điều chỉnh có lý do. | Người mới, người đã tập vài tháng và người đã có kinh nghiệm nhận lộ trình phù hợp đầu vào. Tạo lộ trình không bắt buộc nhập năm sinh. Chỉ áp dụng thay đổi sau khi người dùng duyệt, lịch sử trước đó vẫn đọc được. |
| **P3 · Nhật ký dinh dưỡng** | Nhập nhanh và phân biệt dữ liệu thiếu | Zenox đã có nhóm bữa, món tự tạo, công thức, macro và màn hình vi chất. Thêm sao chép bữa/ngày, bữa yêu thích, đổi khẩu phần g hoặc đơn vị đã khai báo, xem nguồn thực phẩm và mức đầy đủ dữ liệu. Hiện ô chưa có dữ liệu riêng với 0 thực. | Cùng món 100 g và 150 g cho tỷ lệ nhất quán. Thực phẩm thiếu dữ liệu vi chất không bị diễn giải như không chứa vi chất. Sửa công thức không làm đổi nhật ký cũ. |
| **P4 · Lịch, nhắc và tổng kết tuần** | Nối lịch tập, mục tiêu và nhật ký | Giữ luồng Xếp lịch tuần, nhắc trước giờ và hỏi trước khi sửa lịch. Nối dashboard tuần với ba trạng thái dự kiến, đã làm và thiếu dữ liệu. Khi lịch đổi, đề xuất khung thay thế, giữ nguyên thời lượng. Sau đó thử widget/Live Activities trên iPhone đã ký. | Hai buổi cùng tên không nhập làm một, giờ đã xác nhận và giờ bận được tính đúng. Nhật ký thiếu hiện rõ. Sau khi người dùng từ chối đề xuất, lịch đã xác nhận không bị dời. |

## Cách triển khai và đo

1. **P1 làm trước các thay đổi thuật toán.** Chốt bộ dữ liệu kiểm thử gồm lịch sử thật, buổi điểm danh, hiệp 0 kg và bài có mã chứa dấu gạch ngang. Làm truy vấn và trạng thái trống trước, rồi thêm biểu đồ. Kỷ lục và biểu đồ dùng chung quy tắc lọc.
2. **P2 bắt đầu bằng dữ liệu đầu vào và duyệt lộ trình.** Hồ sơ, lộ trình đã duyệt và đề xuất mới có vòng đời riêng. Mỗi đề xuất hiển thị trường thay đổi và có thể bỏ qua. Kiểm tra lại các trường hợp cũ trước khi đổi logic tạo lộ trình.
3. **P3 giữ nguyên nhật ký đã ghi.** Kiểm thử quy đổi khẩu phần, món chưa có dữ liệu, lịch sử sau khi sửa công thức và tách tài khoản. Chỉ sau đó mới đánh giá nhập dữ liệu theo mã vạch hoặc nguồn công khai được cấp phép.
4. **P4 giữ một nguồn lịch đã xác nhận.** Cùng một mục hiển thị nhất quán ở Tập luyện, Lịch Zenox, lời nhắc và widget. Kiểm tra thay đổi múi giờ, lịch lặp, buổi qua nửa đêm, đồng bộ, mất mạng và đổi tài khoản. Ghi rõ các phép thử cần iPhone thật.
5. **Chốt từng bản bằng test và thao tác thực.** Chạy test, lint và build. Kiểm thử trên mobile và desktop bằng một hồ sơ mẫu, một hồ sơ không có lịch sử và một hồ sơ có dữ liệu cũ. Khi phát hành, đối chiếu commit với đúng bundle trên web.
