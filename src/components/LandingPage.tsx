import { useState, type KeyboardEvent } from 'react';
import { ArrowDown, ArrowRight, CalendarDays, ChevronDown, Dumbbell, MoveUpRight, Route, Salad } from 'lucide-react';
import { ZenoxMark } from './ZenoxMark';
import './zenoxLanding.css';

interface LandingPageProps {
  onEnterApp: () => void;
  onOpenLogin?: () => void;
  isLoggedIn?: boolean;
  userName?: string;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
}

const screens = [
  { id: 'training', label: 'Tập luyện', icon: Dumbbell, title: 'Ghi từng hiệp, thấy từng bước tiến', description: 'Ghi mức tạ, số lần và RIR ngay trong buổi tập. Mở lịch sử của từng bài để so sánh 4, 8 hoặc 12 tuần.', alt: 'Buổi tập thân trên với các hiệp Bench Press trong Zenox' },
  { id: 'calendar', label: 'Lịch', icon: CalendarDays, title: 'Dành chỗ cho những việc quan trọng', description: 'Xem lịch làm việc và lịch tập cùng nhau. Chọn khung giờ trống và duyệt lịch trước khi lưu.', alt: 'Lịch tháng Zenox có khung làm việc, buổi tập và thời gian nghỉ' },
  { id: 'nutrition', label: 'Dinh dưỡng', icon: Salad, title: 'Nhìn lại cả ngày ăn uống', description: 'Ghi các món theo bữa, xem năng lượng, đạm, carb và chất béo so với mục tiêu trong ngày.', alt: 'Nhật ký dinh dưỡng và biểu đồ macro trong Zenox' },
  { id: 'roadmap', label: 'Lộ trình', icon: Route, title: 'Theo dõi mục tiêu qua từng giai đoạn', description: 'Lập lộ trình từ hồ sơ và kinh nghiệm tập. Đối chiếu số đo với mốc dự kiến, rồi tự duyệt đề xuất điều chỉnh.', alt: 'Lộ trình sức mạnh và bảng check-in cân nặng trong Zenox' },
] as const;

const questions = [
  { title: 'Zenox giúp mình làm gì?', body: 'Bạn có thể quản lý lịch, lập lộ trình, ghi buổi tập và theo dõi các bữa ăn trong cùng một nơi.' },
  { title: 'Zenox xử lý thế nào khi lịch thay đổi?', body: 'Khi phát hiện thay đổi, Zenox cho bạn xem lại và chọn sửa lịch hoặc giữ lịch hiện tại.' },
  { title: 'Dùng Zenox trên iPhone thế nào?', body: 'Bạn có thể mở Zenox trong trình duyệt. Nhắc lịch khi khóa máy, widget và Live Activities cần phiên bản iOS tương thích và quyền thông báo phù hợp.' },
] as const;

const screenshot = (id: string) => `/landing/${id}.webp`;

export function LandingPage({ onEnterApp, onOpenLogin, isLoggedIn, userName }: LandingPageProps) {
  const [selected, setSelected] = useState(0);
  const [requested, setRequested] = useState<number[]>([0]);
  const [loaded, setLoaded] = useState<number[]>([]);
  const current = screens[selected];
  const action = isLoggedIn ? 'Mở Zenox' : 'Bắt đầu với Zenox';

  function requestImage(index: number) {
    setRequested((previous) => previous.includes(index) ? previous : [...previous, index]);
  }

  function select(index: number) {
    requestImage(index);
    setSelected(index);
  }

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = screens.length - 1;
    const next = event.key === 'ArrowRight' ? (index + 1) % screens.length
      : event.key === 'ArrowLeft' ? (index + last) % screens.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? last : -1;
    if (next < 0) return;
    event.preventDefault();
    select(next);
    document.getElementById(`zl-tab-${screens[next].id}`)?.focus();
  }

  return (
    <div className="zl" id="dau-trang">
      <a className="zl-skip" href="#noi-dung">Đến nội dung</a>
      <header className="zl-header">
        <nav className="zl-shell zl-nav" aria-label="Điều hướng trang giới thiệu">
          <a className="zl-brand" href="#dau-trang"><ZenoxMark /> ZENOX</a>
          <div className="zl-nav-links">
            <a href="#xem-truoc">Sản phẩm</a>
            <a href="#tinh-nang">Tính năng</a>
            <a href="#cau-hoi">Hỏi đáp</a>
          </div>
          <button type="button" className="zl-login" onClick={onOpenLogin ?? onEnterApp}>
            {isLoggedIn ? 'Workspace' : 'Đăng nhập'} <MoveUpRight size={15} aria-hidden="true" />
          </button>
        </nav>
      </header>
      <main id="noi-dung">
        <section className="zl-hero" aria-labelledby="zl-title">
          <div className="zl-shell">
            <div className="zl-hero-content">
              <h1 id="zl-title">Lịch và mục tiêu<br />trong một nơi.</h1>
              <div className="zl-intro">
                <ZenoxMark className="zl-hero-mark" />
                {isLoggedIn && userName && <p className="zl-greeting">Chào {userName}.</p>}
                <p>Một nơi để xếp lịch, ghi buổi tập và theo dõi dinh dưỡng. Từ việc cần làm hôm nay đến mục tiêu dài hạn của bạn.</p>
                <div className="zl-actions">
                  <button type="button" className="zl-cta" onClick={onEnterApp}>{action}<ArrowRight size={18} aria-hidden="true" /></button>
                  <a href="#xem-truoc" className="zl-down" aria-label="Xem giao diện Zenox"><ArrowDown size={18} aria-hidden="true" /></a>
                </div>
              </div>
            </div>

            <section id="xem-truoc" className="zl-showcase" aria-label="Xem giao diện Zenox">
              <div className="zl-showcase-bar">
                <div role="tablist" aria-label="Màn hình trong Zenox" className="zl-tabs">
                  {screens.map(({ id, label, icon: Icon }, index) => (
                    <button type="button" role="tab" key={id} id={`zl-tab-${id}`} aria-controls="zl-screen"
                      aria-selected={selected === index} tabIndex={selected === index ? 0 : -1}
                      onPointerEnter={() => requestImage(index)} onFocus={() => requestImage(index)}
                      onClick={() => select(index)} onKeyDown={(event) => moveTab(event, index)}>
                      <Icon size={16} aria-hidden="true" /><span>{label}</span>
                    </button>
                  ))}
                </div>
                <div className="zl-sample">
                  <span>Ảnh giao diện · Dữ liệu mẫu</span>
                  <a href={screenshot(current.id)} target="_blank" rel="noopener noreferrer"
                    aria-label={`Mở ảnh ${current.label} kích thước gốc`}>
                    Phóng to <MoveUpRight size={12} aria-hidden="true" />
                  </a>
                </div>
              </div>
              <div id="zl-screen" className="zl-screen" role="tabpanel" aria-labelledby={`zl-tab-${current.id}`}>
                {requested.map((index) => (
                  <img key={screens[index].id} src={screenshot(screens[index].id)} width={2400} height={1380}
                    className={selected === index ? 'zl-active-screen' : ''}
                    aria-hidden={selected !== index} alt={screens[index].alt} decoding="async"
                    fetchPriority={index === 0 ? 'high' : 'auto'}
                    onLoad={() => setLoaded((previous) => previous.includes(index) ? previous : [...previous, index])} />
                ))}
                {!loaded.includes(selected) && <span className="zl-image-loading" role="status">Đang tải ảnh giao diện</span>}
              </div>
            </section>
          </div>
        </section>

        <section id="tinh-nang" className="zl-shell zl-features" aria-labelledby="zl-features-title">
          <div className="zl-section-head">
            <h2 id="zl-features-title">Workspace Zenox</h2>
            <p>Xem lịch, buổi tập, nhật ký ăn uống và tiến độ theo cùng một kế hoạch.</p>
          </div>
          <div className="zl-grid">
            {screens.map(({ id, icon: Icon, label, title, description }, index) => (
              <article className={`zl-feature zl-feature-${id}`} key={id}>
                <div className="zl-feature-copy">
                  <span className="zl-feature-label"><Icon size={16} aria-hidden="true" />{label}</span>
                  <h3>{title}</h3>
                  <p>{description}</p>
                  <a href="#xem-truoc" onClick={() => select(index)}>Xem {label.toLowerCase()}<ArrowRight size={16} aria-hidden="true" /></a>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section id="cau-hoi" className="zl-shell zl-faq" aria-labelledby="zl-faq-title">
          <h2 id="zl-faq-title">Hỏi đáp</h2>
          <div>{questions.map(({ title, body }) => (
            <details key={title}><summary>{title}<ChevronDown size={18} aria-hidden="true" /></summary><p>{body}</p></details>
          ))}</div>
        </section>
        <section className="zl-shell zl-end" aria-label="Mở Zenox">
          <h2>Bắt đầu với lịch hôm nay.</h2>
          <button type="button" className="zl-cta" onClick={onEnterApp}>{action}<ArrowRight size={18} aria-hidden="true" /></button>
        </section>
      </main>
      <footer className="zl-shell zl-footer">
        <a className="zl-brand" href="#dau-trang"><ZenoxMark /> ZENOX</a>
        <div><a href="/privacy.html">Quyền riêng tư</a><a href="/terms.html">Điều khoản</a></div>
      </footer>
    </div>
  );
}
