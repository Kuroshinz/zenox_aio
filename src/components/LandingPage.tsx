import { useState, type KeyboardEvent } from 'react';
import {
  Activity, ArrowDown, ArrowRight, CalendarDays, ChartNoAxesColumnIncreasing,
  ChevronDown, ChevronRight, CircleCheck, Clock3, Dumbbell, Flame, MoveUpRight,
  Route, Salad, Smartphone,
} from 'lucide-react';
import './zenoxLanding.css';

interface LandingPageProps {
  onEnterApp: () => void;
  onOpenLogin?: () => void;
  isLoggedIn?: boolean;
  userName?: string;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
}

const preview = [
  {
    id: 'calendar', icon: CalendarDays, label: 'Lịch', heading: 'Nhịp tuần của bạn',
    caption: 'Tuần mẫu · 12–18 tháng 10',
    metrics: [['06', 'Việc trong lịch'], ['03', 'Buổi tập đã xếp'], ['02', 'Khung giờ còn trống']],
    chart: { title: 'Thời gian theo ngày', unit: 'giờ', values: [3, 5, 2, 6, 4, 2, 1], max: 8, labels: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] },
    list: { title: 'Tiếp theo', rows: [['08:30', 'Làm việc tập trung'], ['12:00', 'Ăn trưa'], ['17:30', 'Thân trên']] },
  },
  {
    id: 'training', icon: Dumbbell, label: 'Tập luyện', heading: 'Tiến bộ qua từng hiệp',
    caption: 'Nhật ký mẫu · Bench Press',
    metrics: [['60 kg', 'Hiệp nặng nhất'], ['4 × 8', 'Hiệp × reps'], ['2', 'Reps còn dự trữ']],
    chart: { title: 'Thành tích qua 7 buổi', unit: 'kg', values: [42, 45, 42, 50, 50, 55, 60], max: 72, labels: ['1', '2', '3', '4', '5', '6', '7'] },
    list: { title: 'Nhật ký hiệp', rows: [['1', '52,5 kg × 8'], ['2', '55 kg × 8'], ['3', '60 kg × 8']] },
  },
  {
    id: 'nutrition', icon: Salad, label: 'Dinh dưỡng', heading: 'Nhìn rõ từng bữa ăn',
    caption: 'Nhật ký mẫu · Hôm nay',
    metrics: [['1.960', 'kcal đã ghi'], ['126 g', 'Protein'], ['24 g', 'Chất xơ']],
    chart: { title: 'Năng lượng theo bữa', unit: 'kcal', values: [440, 620, 260, 640], max: 800, labels: ['Sáng', 'Trưa', 'Phụ', 'Tối'] },
    list: { title: 'Các bữa đã ghi', rows: [['07:30', 'Yến mạch và sữa chua'], ['12:00', 'Cơm và gà'], ['19:00', 'Cá và rau']] },
  },
  {
    id: 'roadmap', icon: Route, label: 'Lộ trình', heading: 'Biết mình đang ở giai đoạn nào',
    caption: 'Lộ trình mẫu · Tuần 4 trên 8',
    metrics: [['04 / 08', 'Tuần đã qua'], ['02', 'Giai đoạn'], ['03', 'Check-in đã ghi']],
    chart: { title: 'Số buổi đã ghi mỗi tuần', unit: 'buổi', values: [2, 3, 2, 3, 0, 0, 0, 0], max: 4, labels: ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'] },
    list: { title: 'Các mốc', rows: [['T1', 'Bắt đầu ghi buổi tập'], ['T4', 'Xem lại tiến độ'], ['T8', 'Tổng kết giai đoạn']] },
  },
] as const;

const highlights = [
  { id: 'training', icon: Dumbbell, title: 'Vào phòng tập với kế hoạch rõ ràng', body: 'Điền lại tạ lần trước, ghi kg, reps và RIR theo từng hiệp. Dùng đồng hồ nghỉ rồi lưu buổi vào lịch sử.', link: 'Xem mẫu buổi tập' },
  { id: 'nutrition', icon: Salad, title: 'Biết hôm nay mình đã ăn gì', body: 'Ghi theo bữa, thêm món thường dùng và theo dõi macro cùng các chỉ số dinh dưỡng trong ngày.', link: 'Xem mẫu nhật ký' },
  { id: 'roadmap', icon: Route, title: 'Chia mục tiêu thành từng giai đoạn', body: 'Dùng hồ sơ, số tháng tập và mục tiêu để tạo lộ trình. Theo dõi các mốc và xem lại tiến độ qua check-in.', link: 'Xem mẫu lộ trình' },
] as const;

const questions = [
  { title: 'Zenox giúp mình làm gì?', body: 'Bạn có thể quản lý lịch, lập lộ trình, ghi buổi tập và theo dõi các bữa ăn trong cùng một nơi.' },
  { title: 'Zenox có tự dời lịch của mình không?', body: 'Bạn xem đề xuất rồi xác nhận lịch muốn lưu. Khi phát hiện thay đổi, Zenox có thể hỏi bạn có muốn xem và sửa lịch hay giữ lịch hiện tại.' },
  { title: 'Dùng Zenox trên iPhone thế nào?', body: 'Bạn có thể mở trang web từ trình duyệt. Widget, Live Activities và nhắc lịch khi khóa máy cần phiên bản app iOS tương thích và quyền thông báo trên thiết bị.' },
] as const;

type PreviewId = (typeof preview)[number]['id'];

function WorkspacePreview({ selected, onSelect }: { selected: PreviewId; onSelect: (id: PreviewId) => void }) {
  const data = preview.find((tab) => tab.id === selected) ?? preview[0];
  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'ArrowRight' ? (index + 1) % preview.length
      : event.key === 'ArrowLeft' ? (index - 1 + preview.length) % preview.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? preview.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    onSelect(preview[next].id);
    document.getElementById(`zenox-preview-tab-${preview[next].id}`)?.focus();
  }

  return (
    <section id="xem-truoc" className="zl-preview-frame" aria-label="Xem trước không gian làm việc">
      <div className="zl-preview">
        <div className="zl-preview-top">
          <div className="zl-preview-brand"><Activity size={16} aria-hidden="true" /> Zenox Workspace</div>
          <span className="zl-example">Dữ liệu minh họa</span>
        </div>
        <div className="zl-preview-layout">
          <div className="zl-preview-tabs" role="tablist" aria-label="Khu vực xem trước">
            {preview.map(({ id, label, icon: Icon }, index) => (
              <button type="button" role="tab" id={`zenox-preview-tab-${id}`} key={id}
                aria-selected={selected === id} aria-controls="zenox-preview-panel"
                tabIndex={selected === id ? 0 : -1} onKeyDown={(event) => moveTab(event, index)}
                onClick={() => onSelect(id)}>
                <Icon size={17} aria-hidden="true" /><span>{label}</span>
                <ChevronRight className="zl-tab-chevron" size={13} aria-hidden="true" />
              </button>
            ))}
          </div>
          <div className="zl-preview-data" id="zenox-preview-panel" role="tabpanel" aria-labelledby={`zenox-preview-tab-${selected}`} key={selected}>
            <div className="zl-data-header"><div><h2>{data.heading}</h2><p>{data.caption}</p></div><ChartNoAxesColumnIncreasing size={20} aria-hidden="true" /></div>
            <div className="zl-data-metrics">
              {data.metrics.map(([value, label]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}
            </div>
            <div className="zl-preview-bottom">
              <div className="zl-chart">
                <div className="zl-chart-heading"><h3>{data.chart.title}</h3><span>{data.chart.unit}</span></div>
                <div className="zl-chart-grid" role="img" aria-label={`${data.chart.title}: ${data.chart.values.map((value, i) => `${data.chart.labels[i]}: ${value} ${data.chart.unit}`).join(', ')}`}>
                  {data.chart.values.map((value, i) => (
                    <div className="zl-chart-column" key={data.chart.labels[i]}>
                      <span className="zl-chart-bar" style={{ height: `${value / data.chart.max * 100}%` }} title={`${value} ${data.chart.unit}`} />
                      <small>{data.chart.labels[i]}</small>
                    </div>
                  ))}
                </div>
              </div>
              <div className="zl-preview-list">
                <h3>{data.list.title}</h3>
                <ul>{data.list.rows.map(([time, label]) => <li key={time}><span>{time}</span><strong>{label}</strong></li>)}</ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function LandingPage({ onEnterApp, onOpenLogin, isLoggedIn, userName }: LandingPageProps) {
  const [selected, setSelected] = useState<PreviewId>('calendar');
  const openLabel = isLoggedIn ? 'Mở Zenox' : 'Bắt đầu với Zenox';
  return (
    <div className="zl" id="dau-trang">
      <a className="zl-skip" href="#noi-dung">Đến nội dung</a>
      <header className="zl-header">
        <nav className="zl-nav zl-shell" aria-label="Điều hướng trang giới thiệu">
          <a className="zl-brand" href="#dau-trang"><span className="zl-mark"><Activity size={20} aria-hidden="true" /></span> ZENOX</a>
          <div className="zl-nav-links">
            <a href="#xem-truoc">Sản phẩm</a>
            <a href="#tinh-nang">Tính năng</a>
            <a href="#cau-hoi">Hỏi đáp</a>
          </div>
          <button type="button" className="zl-nav-login" onClick={onOpenLogin ?? onEnterApp}>
            {isLoggedIn ? 'Workspace' : 'Đăng nhập'}<MoveUpRight size={14} aria-hidden="true" />
          </button>
        </nav>
      </header>
      <main id="noi-dung">
        <section className="zl-hero" aria-labelledby="zenox-landing-title">
          <div className="zl-shell">
            <div className="zl-hero-content">
              <div>
                <div className="zl-hero-marker" aria-hidden="true"><span /><span /><span /><span /></div>
                <h1 id="zenox-landing-title">Sắp xếp ngày.<br /><em>Tiến bộ mỗi tuần.</em></h1>
              </div>
              <div className="zl-hero-aside">
                {isLoggedIn && userName && <p className="zl-greeting">Chào {userName}.</p>}
                <p>Đưa lịch, buổi tập và dinh dưỡng về cùng một nơi. Biết hôm nay cần làm gì và thấy mình tiến bộ ra sao.</p>
                <div className="zl-hero-actions">
                  <button type="button" className="zl-cta" onClick={onEnterApp}>{openLabel}<ArrowRight size={19} aria-hidden="true" /></button>
                  <a href="#xem-truoc" className="zl-down" aria-label="Xem thử Zenox"><ArrowDown size={17} aria-hidden="true" /></a>
                </div>
              </div>
            </div>
            <WorkspacePreview selected={selected} onSelect={setSelected} />
          </div>
        </section>
        <section className="zl-feature-section zl-shell" id="tinh-nang" aria-labelledby="zenox-feature-title">
          <div className="zl-section-head">
            <h2 id="zenox-feature-title">Giữ nhịp từ hôm nay<br />đến mục tiêu dài hạn.</h2>
            <p>Dùng Lịch Zenox để chọn giờ tập, ghi lại kết quả và nhìn lại những gì đã làm trong tuần.</p>
          </div>
          <div className="zl-features">
            {highlights.map(({ id, title, body, icon: Icon, link }) => (
              <article className={`zl-feature zl-feature-${id}`} key={id}>
                <div className="zl-feature-icon"><Icon size={23} aria-hidden="true" /></div>
                <h3>{title}</h3><p>{body}</p>
                <a href="#xem-truoc" onClick={() => setSelected(id)}>{link}<ArrowRight size={16} aria-hidden="true" /></a>
              </article>
            ))}
          </div>
          <div className="zl-reminders">
            <div><Clock3 size={22} aria-hidden="true" /><span><strong>Xếp lịch tuần</strong><small>Chọn khung trống rồi duyệt lịch của bạn.</small></span></div>
            <div><CircleCheck size={22} aria-hidden="true" /><span><strong>Xem lại khi lịch đổi</strong><small>Chọn sửa hoặc giữ lịch hiện tại.</small></span></div>
            <div><Smartphone size={22} aria-hidden="true" /><span><strong>Mở lịch trên điện thoại</strong><small>Vào Hôm nay để xem việc sắp tới.</small></span></div>
          </div>
        </section>
        <section className="zl-faq-section" id="cau-hoi" aria-labelledby="zenox-faq-title">
          <div className="zl-shell zl-faq">
            <h2 id="zenox-faq-title">Hỏi đáp</h2>
            <div>{questions.map(({ title, body }) => (
              <details key={title}><summary>{title}<ChevronDown size={18} aria-hidden="true" /></summary><p>{body}</p></details>
            ))}</div>
          </div>
        </section>
        <section className="zl-end zl-shell" aria-label="Mở Zenox">
          <div><Flame size={29} aria-hidden="true" /><h2>Bắt đầu với lịch hôm nay.</h2></div>
          <button type="button" className="zl-cta" onClick={onEnterApp}>{openLabel}<ArrowRight size={19} aria-hidden="true" /></button>
        </section>
      </main>
      <footer className="zl-shell zl-footer">
        <a className="zl-brand" href="#dau-trang"><span className="zl-mark"><Activity size={18} aria-hidden="true" /></span> ZENOX</a>
        <div><a href="/privacy.html">Quyền riêng tư</a><a href="/terms.html">Điều khoản</a></div>
      </footer>
    </div>
  );
}
