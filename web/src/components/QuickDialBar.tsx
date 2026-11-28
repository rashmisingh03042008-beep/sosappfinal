import { PhoneCall } from 'lucide-react';

const HELPLINES = [
  { number: '112', label: 'Emergency' },
  { number: '1091', label: 'Women' },
  { number: '181', label: 'Helpline' },
] as const;

export function QuickDialBar() {
  return (
    <section aria-label="Emergency quick dial numbers" className="w-full">
      <div className="mb-1.5 flex items-center justify-between px-0.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted dark:text-[#9AA1AE]">
          Direct Helpline Call
        </span>
        <span className="text-[11px] text-ink-muted dark:text-[#9AA1AE]">Works offline</span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {HELPLINES.map((item) => (
          <a
            key={item.number}
            href={`tel:${item.number}`}
            aria-label={`Call ${item.number} ${item.label}`}
            className="flex min-h-[56px] items-center justify-center gap-2 rounded-xl border border-paper-border bg-white px-3 py-2 text-ink transition-colors hover:bg-paper-subtle active:scale-[0.99] dark:border-night-border dark:bg-night-surface dark:text-[#F4F1EC] dark:hover:bg-night-elevated"
          >
            <PhoneCall className="h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
            <div className="text-left leading-tight">
              <div className="text-base font-bold tabular-nums">{item.number}</div>
              <div className="text-[11px] text-ink-muted dark:text-[#9AA1AE]">{item.label}</div>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
