import './zenoxMark.css';

export function ZenoxMark({ className = '' }: { className?: string }) {
  return (
    <span className={`zenox-mark ${className}`} aria-hidden="true">
      <img src="/icon-192.png" width={192} height={192} alt="" decoding="async" />
    </span>
  );
}
