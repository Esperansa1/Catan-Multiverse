import { useEffect, useRef, useState } from 'react';
import { playSound } from './sound';

/** Seconds left at which the countdown turns urgent; `alert` countdowns also tick a warning at each one. */
export const COUNTDOWN_WARNINGS = [10, 5] as const;

/** Seconds left until a server deadline, ticking once a second. Hidden when no deadline is set. */
export function Countdown({ deadline, offset, label, alert = false }: { deadline?: number; offset: number; label: string; alert?: boolean }) {
  const [now, setNow] = useState(() => Date.now() + offset);
  const warned = useRef(new Set<number>());
  useEffect(() => { warned.current.clear(); }, [deadline]);
  useEffect(() => {
    if (deadline === undefined) return;
    const timer = window.setInterval(() => setNow(Date.now() + offset), 500);
    return () => window.clearInterval(timer);
  }, [deadline, offset]);
  if (deadline === undefined) return null;
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  if (alert) for (const mark of COUNTDOWN_WARNINGS) if (seconds <= mark && seconds > 0 && !warned.current.has(mark)) {
    warned.current.add(mark);
    playSound('warning');
  }
  return <span className={`countdown ${seconds <= COUNTDOWN_WARNINGS[0] ? 'countdown-urgent' : ''}`} role="timer"
    aria-label={`${label}: ${seconds} seconds left`}>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>;
}
