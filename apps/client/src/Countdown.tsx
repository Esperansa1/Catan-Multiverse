import { useEffect, useState } from 'react';

/** Seconds left until a server deadline, ticking once a second. Hidden when no deadline is set. */
export function Countdown({ deadline, offset, label }: { deadline?: number; offset: number; label: string }) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    if (deadline === undefined) return;
    const timer = window.setInterval(() => setNow(Date.now() + offset), 500);
    return () => window.clearInterval(timer);
  }, [deadline, offset]);
  if (deadline === undefined) return null;
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  return <span className={`countdown ${seconds <= 10 ? 'countdown-urgent' : ''}`} role="timer"
    aria-label={`${label}: ${seconds} seconds left`}>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>;
}
