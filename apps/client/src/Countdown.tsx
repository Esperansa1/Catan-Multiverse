import { useEffect, useRef, useState } from 'react';
import { playSound } from './sound';

/** Seconds left at which the countdown turns urgent; `alert` countdowns also tick a warning at each one. */
export const COUNTDOWN_WARNINGS = [10, 5] as const;

/** Seconds left until a server deadline, looked at twice a second; nothing when none is set. `offset` is how far the server's clock is ahead. */
export function useSecondsLeft(deadline: number | undefined, offset: number) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    if (deadline === undefined) return;
    const timer = window.setInterval(() => setNow(Date.now() + offset), 500);
    return () => window.clearInterval(timer);
  }, [deadline, offset]);
  return deadline === undefined ? undefined : Math.max(0, Math.ceil((deadline - now) / 1000));
}
export const clockText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** The time left, ticking once a second. Hidden when no deadline is set. */
export function Countdown({ deadline, offset, label, alert = false }: { deadline?: number; offset: number; label: string; alert?: boolean }) {
  const seconds = useSecondsLeft(deadline, offset);
  const warned = useRef(new Set<number>());
  useEffect(() => { warned.current.clear(); }, [deadline]);
  if (seconds === undefined) return null;
  if (alert) for (const mark of COUNTDOWN_WARNINGS) if (seconds <= mark && seconds > 0 && !warned.current.has(mark)) {
    warned.current.add(mark);
    playSound('warning');
  }
  return <span className={`countdown ${seconds <= COUNTDOWN_WARNINGS[0] ? 'countdown-urgent' : ''}`} role="timer"
    aria-label={`${label}: ${seconds} seconds left`}>{clockText(seconds)}</span>;
}
