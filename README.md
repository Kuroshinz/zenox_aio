# Google Calendar Pro — Lịch Thông Minh

Ứng dụng quản lý lịch & thói quen viết bằng React 19 + TypeScript + Vite + Tailwind CSS v4, tích hợp **đồng bộ dữ liệu thật** với Google Calendar.

## Tính năng

- **Xem lịch**: Ngày / Tuần / Tháng / Năm, kéo-thả và thay đổi thời lượng sự kiện.
- **Âm lịch Việt Nam**: hiển thị song song dương lịch, ngày lễ, giờ hoàng đạo.
- **Đồng bộ Google Calendar thật** (3 cách, xem bên dưới).
- **Multi-Hub**: Pomodoro, Tài chính, Học tập, Sức khỏe.
- **Google Meet room** trong app, nhập/xuất `.ics`, phân tích thời gian, cảnh báo quá tải.
- **Firestore sync** (tuỳ chọn, dùng Firebase project đã cấu hình trong `firebase-applet-config.json`).

## Chạy cục bộ

```bash
npm ci
npm run dev      # http://localhost:3000 (tự nhảy 3001/3002 nếu bận)
npm run lint     # tsc --noEmit
npm run build    # tsc --noEmit && vite build -> dist/
```

