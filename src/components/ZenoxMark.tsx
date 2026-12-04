import { Activity } from 'lucide-react';
import './zenoxMark.css';

export function ZenoxMark({ className = '' }: { className?: string }) {
  return (
    <span className={`zenox-mark ${className}`} aria-hidden="true">
      <Activity strokeWidth={1.85} />
    </span>
  );
}
