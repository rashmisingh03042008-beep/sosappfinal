import { useState } from 'react';
import { Lock, Plus, Search } from 'lucide-react';
import type { DisguiseMode } from '../types';

interface DisguiseOverlayProps {
  mode: Exclude<DisguiseMode, 'none'>;
  pin: string;
  onUnlock: () => void;
}

export function DisguiseOverlay({ mode, pin, onUnlock }: DisguiseOverlayProps) {
  if (mode === 'calculator') {
    return <CalculatorDisguise pin={pin} onUnlock={onUnlock} />;
  }
  return <NotesDisguise pin={pin} onUnlock={onUnlock} />;
}

function CalculatorDisguise({ pin, onUnlock }: { pin: string; onUnlock: () => void }) {
  const [display, setDisplay] = useState('0');
  const [prevValue, setPrevValue] = useState<number | null>(null);
  const [operator, setOperator] = useState<string | null>(null);
  const [waitingNext, setWaitingNext] = useState(false);

  const pressDigit = (d: string) => {
    if (waitingNext) {
      setDisplay(d);
      setWaitingNext(false);
    } else {
      setDisplay((prev) => (prev === '0' ? d : prev.length < 12 ? prev + d : prev));
    }
  };

  const pressDot = () => {
    if (waitingNext) {
      setDisplay('0.');
      setWaitingNext(false);
      return;
    }
    if (!display.includes('.')) {
      setDisplay((prev) => prev + '.');
    }
  };

  const pressClear = () => {
    setDisplay('0');
    setPrevValue(null);
    setOperator(null);
    setWaitingNext(false);
  };

  const compute = (a: number, b: number, op: string): number => {
    switch (op) {
      case '+':
        return a + b;
      case '-':
        return a - b;
      case '*':
        return a * b;
      case '/':
        return b === 0 ? 0 : a / b;
      default:
        return b;
    }
  };

  const pressOperator = (op: string) => {
    const current = parseFloat(display);
    if (prevValue !== null && operator && !waitingNext) {
      const result = compute(prevValue, current, operator);
      setDisplay(String(Number(result.toFixed(6))));
      setPrevValue(result);
    } else {
      setPrevValue(current);
    }
    setOperator(op);
    setWaitingNext(true);
  };

  const pressEquals = () => {
    // Secret PIN gesture: entering the PIN and pressing '=' reveals Kavach
    if (display === pin && operator === null) {
      onUnlock();
      return;
    }
    if (prevValue !== null && operator) {
      const result = compute(prevValue, parseFloat(display), operator);
      setDisplay(String(Number(result.toFixed(6))));
      setPrevValue(null);
      setOperator(null);
      setWaitingNext(true);
    }
  };

  const buttons = [
    ['C', '±', '%', '/'],
    ['7', '8', '9', '*'],
    ['4', '5', '6', '-'],
    ['1', '2', '3', '+'],
    ['0', '.', '='],
  ];

  const handleKey = (label: string) => {
    if (/^\d$/.test(label)) return pressDigit(label);
    if (label === '.') return pressDot();
    if (label === 'C') return pressClear();
    if (label === '±') {
      setDisplay((d) => (d.startsWith('-') ? d.slice(1) : d === '0' ? '0' : `-${d}`));
      return;
    }
    if (label === '%') {
      setDisplay((d) => String(parseFloat(d) / 100));
      return;
    }
    if (label === '=') return pressEquals();
    return pressOperator(label);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between bg-[#111317] p-5 text-[#F4F1EC]"
      aria-label="Calculator"
    >
      <div className="flex items-center justify-between text-xs text-[#7E8594]">
        <span>Standard Calculator</span>
        <span>Enter PIN + = to unlock</span>
      </div>

      <div className="my-auto flex flex-col items-end justify-end py-6">
        <div className="min-h-[24px] text-sm text-[#7E8594] tabular-nums">
          {prevValue !== null && operator ? `${prevValue} ${operator}` : ''}
        </div>
        <div className="mt-1 break-all text-right text-5xl font-semibold tabular-nums">
          {display}
        </div>
      </div>

      <div className="mx-auto grid w-full max-w-sm gap-2.5">
        {buttons.map((row, idx) => (
          <div
            key={idx}
            className={`grid gap-2.5 ${row.length === 3 ? 'grid-cols-4' : 'grid-cols-4'}`}
          >
            {row.map((label) => {
              const isZero = label === '0';
              const isOp = ['/', '*', '-', '+', '='].includes(label);
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => handleKey(label)}
                  className={`${isZero ? 'col-span-2' : ''} flex min-h-[64px] items-center justify-center rounded-2xl text-xl font-semibold transition-colors active:scale-[0.98] ${
                    isOp
                      ? 'bg-[#2C313C] text-[#F4F1EC] hover:bg-[#3A404E]'
                      : 'bg-[#1B1F27] text-[#F4F1EC] hover:bg-[#252A34]'
                  }`}
                >
                  {label === '*' ? '×' : label === '/' ? '÷' : label}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function NotesDisguise({ pin, onUnlock }: { pin: string; onUnlock: () => void }) {
  const [search, setSearch] = useState('');
  const [notes, setNotes] = useState([
    {
      id: '1',
      title: 'Weekly Groceries',
      body: 'Milk, whole wheat bread, tomatoes, ginger, green tea, almonds.',
      date: 'Today',
    },
    {
      id: '2',
      title: 'Project Review Checklist',
      body: 'Confirm slide timing, review Q3 budget numbers, send updated PDF.',
      date: 'Yesterday',
    },
    {
      id: '3',
      title: 'Books to Read',
      body: 'The Art of Doing Science and Engineering, Invisible Women.',
      date: 'Nov 22',
    },
  ]);
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [adding, setAdding] = useState(false);

  const handleSearchChange = (val: string) => {
    setSearch(val);
    if (val.trim() === pin) {
      onUnlock();
    }
  };

  const addNote = () => {
    if (!newTitle.trim() && !newBody.trim()) return;
    setNotes((prev) => [
      {
        id: String(Date.now()),
        title: newTitle.trim() || 'Untitled Note',
        body: newBody.trim(),
        date: 'Just now',
      },
      ...prev,
    ]);
    setNewTitle('');
    setNewBody('');
    setAdding(false);
  };

  const filtered = notes.filter(
    (n) =>
      n.title.toLowerCase().includes(search.toLowerCase()) ||
      n.body.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-paper p-5 text-ink dark:bg-night dark:text-[#F4F1EC]">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold">Notes</h1>
            <p className="text-xs text-ink-muted dark:text-[#9AA1AE]">Personal notebook</p>
          </div>
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-paper-border bg-white px-3 text-sm font-medium dark:border-night-border dark:bg-night-surface"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New
          </button>
        </div>

        <div className="relative mb-4">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Search notes (or type PIN to unlock)"
            aria-label="Search notes or enter unlock PIN"
            className="min-h-[48px] w-full rounded-xl border border-paper-border bg-white pl-10 pr-10 text-sm focus:border-ink focus:outline-none dark:border-night-border dark:bg-night-surface"
          />
          <Lock
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted/60"
            aria-hidden="true"
          />
        </div>

        {adding && (
          <div className="mb-4 rounded-xl border border-paper-border bg-white p-3.5 dark:border-night-border dark:bg-night-surface">
            <input
              type="text"
              placeholder="Title"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="mb-2 w-full border-b border-paper-border bg-transparent pb-1.5 text-sm font-semibold focus:outline-none dark:border-night-border"
            />
            <textarea
              placeholder="Write a note..."
              rows={2}
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              className="w-full bg-transparent text-sm focus:outline-none"
            />
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdding(false)}
                className="rounded-lg px-3 py-1.5 text-xs text-ink-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={addNote}
                className="rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white dark:bg-[#F4F1EC] dark:text-ink"
              >
                Save
              </button>
            </div>
          </div>
        )}

        <div className="space-y-3 overflow-y-auto">
          {filtered.map((n) => (
            <div
              key={n.id}
              className="rounded-xl border border-paper-border bg-white p-4 dark:border-night-border dark:bg-night-surface"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-sans text-base font-semibold">{n.title}</h2>
                <span className="text-xs text-ink-muted dark:text-[#9AA1AE]">{n.date}</span>
              </div>
              <p className="mt-1 text-sm text-ink-muted dark:text-[#9AA1AE]">{n.body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
