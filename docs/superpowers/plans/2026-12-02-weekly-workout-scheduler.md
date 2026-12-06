# Zenox Weekly Workout Scheduler Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Mục tiêu:** Xếp các buổi tập của một tuần theo giờ rảnh, cho người dùng chỉnh đề xuất và xác nhận lịch trong một lần lưu.

**Kiến trúc:** Lưu ngày và giờ đã xác nhận theo mã giáo án và ngày thứ Hai trong dữ liệu Tập luyện. Bộ lập lịch thuần TypeScript tính đề xuất và kiểm tra yêu cầu lưu. Lịch tập và Lịch Zenox hiển thị cùng dữ liệu đã xác nhận.

**Công nghệ:** React 19, TypeScript, Vite, Tailwind CSS, `node:test` qua `tsx` và cơ chế lưu theo tài khoản hiện có.

**Đặc tả:** [2026-12-02-weekly-workout-scheduler-design.md](../specs/2026-12-02-weekly-workout-scheduler-design.md)

## Ràng buộc chung

- Xếp từ thứ Hai đến Chủ nhật cho tuần hiện tại hoặc tuần tương lai. Ngày giờ theo đồng hồ cục bộ của Lịch Zenox. Mặc định 75 phút mỗi buổi và ưu tiên 17:30 khi chưa có giờ đã xác nhận.
- Giữ đủ thời lượng trong khung giờ cùng ngày. Tránh sự kiện có giờ, khoảng Kỳ nghỉ và buổi tập giữ nguyên. Sự kiện cả ngày thông thường dùng để tham khảo. Các sự kiện đã xuất độc lập là lịch bận.
- Giữ thứ tự giáo án, sau đó tối đa số buổi xếp được, số buổi giữ đúng ngày hiện tại, rồi giảm tổng độ lệch so với giờ mong muốn. Chốt hòa theo ngày giờ sớm hơn và thứ tự dòng ổn định. Quy tắc này cũng áp dụng khi người dùng đổi đề xuất.
- Giữ nguyên nhật ký tập, bài, tạ, reps và RIR. Cập nhật lịch Zenox qua dữ liệu giáo án theo tài khoản. Đồng bộ Google Calendar và tự xếp bù khi lịch thay đổi nằm ngoài phạm vi bản đầu.
- Kế hoạch chọn các mặc định thao tác sau để triển khai: chọn sẵn các buổi chưa tập, cho chỉnh thời lượng từng buổi, và dùng một khung giờ áp dụng cho mọi ngày được chọn. Dùng thứ tự hiển thị của giáo án (thứ tự ngày gốc và thứ tự mảng khi cùng ngày); ngày đã dời ảnh hưởng ưu tiên tìm khung, không đổi thứ tự giáo án.
- Workspace có thay đổi cũ. Khi chạy từng nhiệm vụ, chỉ đưa các hunk thuộc nhiệm vụ đó vào commit. Nếu quyền ghi Git chưa được khôi phục, ghi nhận kết quả kiểm thử và checkpoint trong workspace.

## Bản đồ tệp

| Tệp | Trách nhiệm |
| --- | --- |
| `src/types/productivity.ts`, `src/utils/workoutTracking.ts` | Khung đã xác nhận, nhận diện lần tập theo tuần và tương thích ngoại lệ cũ. |
| `src/utils/weeklyWorkoutScheduler.ts` | Đề xuất tối ưu theo quy tắc, lựa chọn thay thế và kiểm tra trước khi lưu. |
| `src/hooks/useProductivityStore.ts` | Áp dụng một đợt thay đổi vào dữ liệu giáo án theo tài khoản. |
| `src/utils/fitnessMetrics.ts`, `src/utils/calendarUtils.ts`, `src/App.tsx` | Dựng mục lịch theo ngày, giữ mã ổn định và đưa đúng nguồn lịch bận vào Tập luyện. |
| `src/components/productivity/HealthView.tsx`, `src/components/productivity/fitness/TrainingTab.tsx`, `src/components/productivity/fitness/TrackedScheduleMatrix.tsx` | Truyền dữ liệu, bật công cụ cho tuần đang xem, hiển thị giờ và chuyển thao tác dời tay qua helper chung. |
| `src/components/productivity/fitness/WeeklyWorkoutSchedulerDialog.tsx` | Biểu mẫu, duyệt đề xuất, đổi khung và phản hồi khi có xung đột. |

## Điểm cần rà soát

- Sự kiện kéo qua nửa đêm chặn đúng ngày sau, còn sự kiện cả ngày không chặn giờ tập (nhiệm vụ 2).
- Hai giáo án trùng tên vẫn có hai mục, kể cả khi giờ bắt đầu cách nhau dưới 35 phút (nhiệm vụ 3).
- Giờ cũ còn hiệu lực nếu buổi bị bỏ chọn hoặc không tìm được giờ mới. Trường hợp cả hai buổi đều được thay thế hợp lệ thì có thể dùng khung cũ đã giải phóng (nhiệm vụ 2).
- Chuyển tài khoản hoặc ghi hoàn thành khi cửa sổ đề xuất đang mở sẽ vô hiệu yêu cầu lưu cũ (nhiệm vụ 4).
- Ngày tập cố định không đồng nghĩa với giờ cố định. Ngày đã kín có kết quả chưa xếp và vẫn giữ khung cũ nếu có (nhiệm vụ 2).

## Nhiệm vụ 1 — Dữ liệu khung đã xác nhận

**Tệp:** Sửa `src/types/productivity.ts`, `src/utils/workoutTracking.ts`. Kiểm thử `src/utils/workoutTracking.test.ts`.

**Giao diện bàn giao:** `WorkoutWeekSlot = { date: string; startTime: string; durationMinutes: number }`; `WorkoutWeekPlacement = { planId: string; slot: WorkoutWeekSlot }`; `getWorkoutWeekOccurrence(plan: PlannedSession, weekStart: string, shiftDate: (date: string, days: number) => string): { date: string; slot?: WorkoutWeekSlot }`; `moveWorkoutWeekDate(plan: PlannedSession, weekStart: string, date: string | null, shiftDate: (date: string, days: number) => string): PlannedSession`; `applyWorkoutWeekPlacements(plans: PlannedSession[], weekStart: string, placements: WorkoutWeekPlacement[], updatedAt: number): PlannedSession[]`.

- [ ] Thêm hồi quy đọc dữ liệu cũ `weekMoves['2026-11-30'] = '2026-12-02'` thành ngày 02/12 và `slot === undefined`. Thêm ca xác nhận lúc 18:15, đọc được đúng ngày và giờ. Xác nhận lại cùng mã thay thế khung cũ, giữ nguyên tuần khác và giáo án khác. Dời tay sang ngày mới hoặc đưa về lịch gốc xóa đúng giờ đã xác nhận.
- [ ] Chạy `node --import tsx --test src/utils/workoutTracking.test.ts`. Mong đợi ca mới đỏ vì chưa có giao diện.
- [ ] Thêm trường tùy chọn `PlannedSession.weekSlots?: Record<string, WorkoutWeekSlot>` và các hàm trên. Ghi `weekMoves` cùng lúc để giữ tương thích với dữ liệu hiện có; dùng ngày gốc khi cả hai trường vắng mặt. `plannedWorkoutDates` đọc ngày qua helper chung. Một đợt ghi giữ nguyên các trường giáo án ngoài lịch và dùng chung dấu thời gian.
- [ ] Chạy lại kiểm thử và `npm run lint`. Tạo checkpoint `feat: model weekly workout slots`.

## Nhiệm vụ 2 — Tính đề xuất và kiểm tra lịch trước khi lưu

**Tệp:** Tạo `src/utils/weeklyWorkoutScheduler.ts` và `src/utils/weeklyWorkoutScheduler.test.ts`. Dùng helper từ `workoutTracking.ts`, `fitnessMetrics.ts` và `calendarUtils.ts`.

**Giao diện bàn giao:** `WorkoutSchedulingInput = { weekStart: string; now: Date; plans: PlannedSession[]; workouts: WorkoutSession[]; busyEvents: CalendarEvent[]; awayMode?: AwayBreakPeriod; activeWorkout?: { planId: string; date: string }; allowedDates: string[]; startTime: string; endTime: string; selections: WorkoutSelection[] }`. `WorkoutSelection = { planId: string; durationMinutes: number; keepDate: boolean }`. `WorkoutProposal = { planId: string; slot?: WorkoutWeekSlot; reason: 'preferred' | 'shifted' | 'no-time' | 'fixed-date-full' | 'unavailable' }`. `suggestWorkoutWeek(input: WorkoutSchedulingInput): WorkoutProposal[]`; `getWorkoutSlotAlternatives(input: WorkoutSchedulingInput, placements: WorkoutWeekPlacement[], planId: string): WorkoutWeekSlot[]`; `validateWorkoutWeek(latest: WorkoutSchedulingInput, reviewed: WorkoutSchedulingInput, placements: WorkoutWeekPlacement[]): { ok: true } | { ok: false; affectedPlanIds: string[] }`.

- [ ] Viết `schedules the maximum number in routine order` cho tuần 30/11/2026: ba giáo án cùng thời lượng, chỉ còn hai tối đủ 75 phút. Kiểm tra `assert.equal(proposals.filter(row => row.slot).length, 2)` và một dòng `no-time`. Thêm ca lời giải tốt hơn khi buổi đầu buộc nhường giờ gần nhất cho buổi sau. Thêm ca chỉ xếp đủ nếu đảo thứ tự và kiểm tra Zenox xếp ít hơn.
- [ ] Viết ca ngày đã qua, buổi đã hoàn thành, buổi đang ghi tạ, Kỳ nghỉ, giữ ngày, 75 phút trong khung 74 phút, tiếp giáp không trùng, kết quả lặp lại giống nhau. Dùng khoảng 23:00–01:00 để kiểm tra ngày kế tiếp bị chặn trước 01:00; đối chiếu với sự kiện cả ngày. Thêm trường hợp giữ giờ cũ khi bỏ chọn hoặc thiếu khung mới, đổi được khung cũ khi cả hai buổi có khung thay thế, và lịch bận mới làm `validateWorkoutWeek` trả đúng các mã bị ảnh hưởng.
- [ ] Chạy `node --import tsx --test src/utils/weeklyWorkoutScheduler.test.ts`. Mong đợi đỏ vì chưa có module. Dùng fixture `CalendarEvent` từ bài kiểm thử lịch hiện có, với mốc giờ do test truyền vào.
- [ ] Triển khai các giao diện. Làm phẳng giờ bận thành khoảng nửa mở theo từng ngày. Tái sử dụng `doesEventOccurOnDate` cho sự kiện lặp và xử lý riêng đầu/cuối của sự kiện nhiều ngày trước khi so sánh giờ. Bỏ các mục giáo án được dựng mặc định khỏi nguồn bận; đưa giờ xác nhận vào mô hình bằng mã lần tập để chỉ giải phóng giờ khi có khung thay thế hợp lệ. Tạo khung bắt đầu theo từng phút trong các khoảng trống và tìm phương án tốt nhất theo thứ tự ưu tiên đã ghi. Ghi nhớ kết quả theo vị trí giáo án, mốc kết thúc của khung vừa chọn và trạng thái các khung cũ còn liên quan. Dùng thứ tự ứng viên ổn định. Kiểm tra thêm với bảy buổi và bảy ngày mở để phát hiện việc duyệt tích Descartes các khung giờ. Bỏ qua bản ghi cũ thiếu ngày hoặc giờ hợp lệ theo quy tắc hiện có.
- [ ] Dùng cùng các quy tắc trong `getWorkoutSlotAlternatives` và `validateWorkoutWeek`. Khi kiểm tra trước lưu, so sánh trạng thái của đúng các lần tập liên quan trong bản đã duyệt và dữ liệu mới nhất rồi xác thực toàn bộ khung được gửi. Chỉ trả `ok: true` nếu toàn bộ đợt lưu hợp lệ.
- [ ] Chạy lại test module và `npm run lint`. Tạo checkpoint `feat: suggest conflict-free workout weeks`.

## Nhiệm vụ 3 — Áp dụng thay đổi và hiển thị trên Lịch Zenox

**Tệp:** Sửa `src/hooks/useProductivityStore.ts`, `src/utils/fitnessMetrics.ts`, `src/utils/calendarUtils.ts`, `src/App.tsx`, `src/components/productivity/fitness/TrainingTab.tsx`. Kiểm thử `src/utils/workoutTracking.test.ts`, `src/utils/calendarUtils.test.ts` và `src/services/firestoreSync.test.ts`.

**Giao diện bàn giao:** `updateWorkoutWeek(weekStart: string, placements: WorkoutWeekPlacement[]): void` trả về từ store. `buildWorkoutEvents(workouts, plans, currentWeekStart)` giữ nguyên tham số. Mục đã xác nhận dùng mã `plan-ev-${planId}-${weekStart}-confirmed` nhất quán khi đổi ngày.

- [ ] Thêm kiểm thử hai giáo án cùng tên với giờ bắt đầu cách nhau 30 phút đều qua `deduplicateEvents`. Thêm kiểm thử lịch tương lai, mã giữ nguyên khi đổi ngày, bỏ mục mặc định sau khi có giờ xác nhận, mục tương lai đã ghi hoàn thành không còn đứng ở trạng thái chờ, và quá trình đồng bộ dữ liệu vẫn lọc bỏ mục lịch dẫn xuất nhưng giữ `weekSlots` trong giáo án.
- [ ] Chạy `node --import tsx --test src/utils/workoutTracking.test.ts src/utils/calendarUtils.test.ts src/services/firestoreSync.test.ts`. Mong đợi ca mới đỏ với phần dựng lịch chưa nhận khung.
- [ ] Cài `updateWorkoutWeek` với một lần cập nhật hàm của `setPlannedSessions`. Dựng lịch tuần hiện tại và các ngày thứ Hai tương lai xuất hiện trong `weekSlots`. Giữ một mục xác nhận cho mỗi lần tập, và nhận diện chính xác bằng mã khi lọc trùng; tránh gộp hai lần tập khác nhau bằng tên. Giữ hành vi lọc bản mẫu hiện có cho mục cũ, đồng thời cho phép khung mẫu được người dùng xác nhận hiện lên khi phù hợp. Dùng helper nhiệm vụ 1 cho dời tay.
- [ ] Chạy lại các test và `npm run lint`. Tạo checkpoint `feat: show confirmed workout slots in Zenox Calendar`.

## Nhiệm vụ 4 — Xếp lịch, duyệt và lưu từ phần Tập luyện

**Tệp:** Tạo `src/components/productivity/fitness/WeeklyWorkoutSchedulerDialog.tsx`. Sửa `src/App.tsx`, `src/components/productivity/HealthView.tsx`, `src/components/productivity/fitness/TrainingTab.tsx` và `src/components/productivity/fitness/TrackedScheduleMatrix.tsx`.

**Giao diện bàn giao:** `WeeklyWorkoutSchedulerDialog` nhận `input: WorkoutSchedulingInput`, `onClose: () => void`, `onConfirm: (reviewed: WorkoutSchedulingInput, placements: WorkoutWeekPlacement[]) => ReturnType<typeof validateWorkoutWeek>`. `TrackedScheduleMatrix` nhận tùy chọn `onOpenWeeklyScheduler?: (weekStart: string) => void`. Truyền `updateWorkoutWeek` đến Tập luyện qua `HealthView`.

- [ ] Chốt luồng nghiệm thu với dữ liệu mẫu: ba buổi, một ngày đã qua, một sự kiện bận, một ngày nghỉ, một buổi đang tập. Trước khi triển khai, xác nhận luồng mới chưa có ở `Lịch tập tuần`.
- [ ] Thêm nút `Xếp lịch tuần` ở tuần hiện tại hoặc tuần tương lai. Đưa ngày thứ Hai đang xem, dữ liệu Kỳ nghỉ, giờ cục bộ, bản nháp tập, lịch bận hiện đang hiển thị và các giáo án vào bộ lập lịch. Giữ dữ liệu lịch dùng bởi công cụ xuất hiện có; truyền nguồn đề xuất riêng từ Lịch Zenox sao cho các sự kiện bận riêng không mất đi khi cơ chế hiển thị gộp tên. Tách mục lịch tập dẫn xuất khỏi sự kiện độc lập bằng mã.
- [ ] Thêm chọn ngày, khung giờ, chọn buổi, giữ ngày và thời lượng mặc định 75 phút. Sau khi tạo đề xuất, giữ ảnh chụp dữ liệu đã duyệt. Hiển thị lý do mỗi dòng, khung thay thế, và số buổi có thể lưu hoặc còn chờ. Sửa hoặc bỏ chọn tính lại xung đột. Vô hiệu nút lưu khi không có khung hợp lệ; đóng hộp thoại bỏ thay đổi ở bản xem trước.
- [ ] Khi xác nhận, lấy dữ liệu hiện hành và đồng hồ hiện tại rồi gọi `validateWorkoutWeek`. Gọi `updateWorkoutWeek` đúng một lần nếu thành công. Khi có dòng bị ảnh hưởng, đánh dấu các dòng đó và yêu cầu xem lại; giữ dữ liệu đã lưu. Đóng hộp thoại hoặc hủy đề xuất khi danh tính tài khoản thay đổi.
- [ ] Kiểm tra trên web: mở tuần sau, khóa ngày một buổi, đổi giờ một dòng, hủy rồi mở lại, lưu một phần khi thiếu khung, tải lại và đối chiếu Lịch Zenox. Tạo lịch bận sau khi mở đề xuất để xác nhận lần lưu bị chặn, rồi đổi tài khoản và kiểm tra dữ liệu cách ly. Kiểm tra bàn phím, màn hình điện thoại và lúc không có giáo án. Nếu trình duyệt bị môi trường chặn, ghi rõ môi trường nào chưa được kiểm chứng và chạy thử luồng React bằng phương tiện sẵn có.
- [ ] Chạy `npm test`, `npm run lint`, `npm run build` và `git diff --check`. Tạo checkpoint `feat: review and save workout week suggestions`.
