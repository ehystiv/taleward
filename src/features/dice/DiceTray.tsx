import { useLingui } from '@lingui/react/macro';
import { X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ghostButton, goldButton, iconButton } from '../../components/styles';
import { createDiceArena, type DiceArena } from './diceArena';
import { useDiceStore } from './dice-store';
import { DICE, formatResult, hasDice, type DiceCounts, type DieRoll } from './notation';

const ARENA_ID = 'dice-tray-arena';

/** Floating tray: pick dice, throw them in the 3D arena, read the total. Drag it by its title bar. */
export function DiceTray() {
  const { t } = useLingui();
  const setOpen = useDiceStore((s) => s.setOpen);
  const position = useDiceStore((s) => s.position);
  const setPosition = useDiceStore((s) => s.setPosition);
  const panel = useRef<HTMLElement>(null);
  const arena = useRef<DiceArena | null>(null);
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [counts, setCounts] = useState<DiceCounts>({});
  const [result, setResult] = useState<string | null>(null);
  const [values, setValues] = useState<DieRoll[]>([]);

  useEffect(() => {
    const previous = document.activeElement;
    panel.current?.focus();
    let live = true;
    void createDiceArena(ARENA_ID).then((created) => {
      if (!live) return;
      arena.current = created;
      setReady(true);
    });
    return () => {
      live = false;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  async function roll() {
    if (!arena.current) return;
    setRolling(true);
    const rolls = await arena.current.roll(counts);
    setRolling(false);
    if (rolls.length === 0) return; // cleared while the dice were still rolling
    setValues(rolls);
    setResult(formatResult(counts, rolls));
  }

  function clear() {
    arena.current?.clear();
    setCounts({});
    setValues([]);
    setResult(null);
  }

  function startDrag(event: PointerEvent<HTMLElement>) {
    if (event.target instanceof Element && event.target.closest('button')) return;
    const rect = panel.current?.getBoundingClientRect();
    if (!rect) return;
    grab.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function drag(event: PointerEvent<HTMLElement>) {
    const rect = panel.current?.getBoundingClientRect();
    if (!grab.current || !rect) return;
    // Clamped so the title bar can never leave the viewport.
    setPosition({
      x: Math.min(Math.max(0, event.clientX - grab.current.dx), window.innerWidth - rect.width),
      y: Math.min(Math.max(0, event.clientY - grab.current.dy), window.innerHeight - rect.height),
    });
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') setOpen(false);
  }

  return (
    <section
      ref={panel}
      tabIndex={-1}
      aria-label={t`Dice tray`}
      onKeyDown={onKeyDown}
      style={position ? { left: position.x, top: position.y } : undefined}
      className={`fixed z-30 w-[380px] max-w-[calc(100vw-1rem)] rounded-md border border-gold bg-surface-modal shadow-2xl outline-none ${position ? '' : 'right-12 bottom-16'}`}
    >
      <div
        className="flex cursor-grab touch-none items-center gap-2 border-b border-border-subtle px-3 py-2 font-display text-gold-light active:cursor-grabbing"
        onPointerDown={startDrag}
        onPointerMove={drag}
        onPointerUp={() => (grab.current = null)}
        onPointerCancel={() => (grab.current = null)}
      >
        <span className="mr-auto">{t`Dice tray`}</span>
        <button
          type="button"
          className={iconButton}
          aria-label={t`Close`}
          onClick={() => setOpen(false)}
        >
          <X aria-hidden="true" size={16} />
        </button>
      </div>
      <div
        id={ARENA_ID}
        className="m-3 h-[240px] overflow-hidden rounded-sm border border-border-faint bg-surface-deep [&>canvas]:size-full"
      />
      <div className="flex flex-wrap gap-2 px-3 pb-3">
        {DICE.map((sides) => (
          <button
            key={sides}
            type="button"
            className="rounded-sm border border-border-subtle bg-surface px-3 py-1 font-num text-text hover:border-gold"
            onClick={() => setCounts((c) => ({ ...c, [sides]: (c[sides] ?? 0) + 1 }))}
          >
            d{sides}
            {counts[sides] ? <b className="ml-1 text-gold-light">×{counts[sides]}</b> : null}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 px-3 pb-3">
        <button
          type="button"
          className={goldButton}
          disabled={!ready || rolling || !hasDice(counts)}
          onClick={() => void roll()}
        >
          {t({ message: 'Roll', context: 'dice tray' })}
        </button>
        <button type="button" className={ghostButton} onClick={clear}>
          {t({ message: 'Clear', context: 'dice tray' })}
        </button>
        {result && (
          <div className="ml-auto text-right font-num" role="status">
            <div className="text-sm text-text-muted">{values.map((v) => v.value).join(', ')}</div>
            <b className="text-lg text-gold-light">{result}</b>
          </div>
        )}
      </div>
    </section>
  );
}
