import { cn } from '../../ui/kit';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LOCALE, useLang } from '../../i18n';
import type { Circuit } from '../../quantum/circuit';
import { MISSIONS, check, mission as missionOf, requires, startCircuit, type MissionId } from '../../quantum/missions';
import { useMissionText } from '../../quantum/missions.i18n';
import { encode } from '../../quantum/share';
import { shareHash } from '../../shell';
import { Button, ButtonLink, Meter, Panel, Tag } from '../../ui';
import { Composer } from '../build/Composer';
import { GLYPH } from '../build/presets';
import { StatePanel } from '../build/StatePanel';
import type { LabRun } from '../build/api';
import { share } from '../build/logic';
import { RunPanel } from '../build/RunPanel';
import { useLearnT } from './i18n';
import { after, refuse, statuses, type Refusal } from './path';
import { circuitOf, markDone, withCircuit, type Progress } from './progress';

const TOTAL = MISSIONS.length;
const HINTS = ['hint1', 'hint2', 'hint3'] as const;

interface Props {
  id: MissionId;
  progress: Progress;
  update: (f: (p: Progress) => Progress) => void;
  go: (id: MissionId | null) => void;
}

export function MissionView({ id, progress, update, go }: Props) {
  const t = useLearnT();
  const lang = useLang();
  const text = useMissionText();
  const m = missionOf(id);
  const locked = statuses(progress.done)[id] === 'locked';

  // Held in state, not decoded per render: the composer keeps its selection only while the circuit object is the same.
  const [circuit, setCircuit] = useState<Circuit>(() => circuitOf(id, progress.circuits[id]) ?? startCircuit(m));
  const [step, setStep] = useState<number | null>(null);
  const [hints, setHints] = useState(0);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [ranOnChip, setRanOnChip] = useState(false);
  const result = useMemo(() => check(m, circuit, { ranOnChip }), [m, circuit, ranOnChip]);
  const wasDone = useRef(progress.done.includes(id));

  useEffect(() => {
    if (!refusal) return;
    const h = setTimeout(() => setRefusal(null), 4000);
    return () => clearTimeout(h);
  }, [refusal]);

  useEffect(() => {
    if (result.done) update((p) => markDone(p, id));
  }, [result.done, id, update]);

  const edit = useCallback(
    (c: Circuit) => {
      const r = refuse(m, c);
      if (r) return setRefusal(r);
      setRefusal(null);
      setCircuit(c);
      update((p) => withCircuit(p, id, c));
    },
    [m, id, update],
  );

  const onRun = useCallback(() => setRanOnChip(true), []);
  // While the circuit is still a pair (ideal never reads 01 or 10), their noisy share is exactly the chip's error.
  const chipNote = useCallback((r: LabRun) => {
    if ((r.ideal['01'] ?? 0) + (r.ideal['10'] ?? 0) > 0) return null;
    const all = Object.values(r.noisy).reduce((a, b) => a + b, 0);
    const odd = ((r.noisy['01'] ?? 0) + (r.noisy['10'] ?? 0)) / Math.max(1, all);
    return t.leaked(share(odd, LOCALE[lang]));
  }, [t, lang]);

  const reset = () => {
    setCircuit(startCircuit(m));
    setStep(null);
    setHints(0);
    setRefusal(null);
    setRanOnChip(false);
    update((p) => withCircuit(p, id, null));
  };

  const gates = m.gates.map((g) => GLYPH[g]);
  const doneNow = [...new Set([...progress.done, ...(result.done ? [id] : [])])];
  const next = after(id, doneNow);
  const pct = new Intl.NumberFormat(LOCALE[lang], { style: 'percent', maximumFractionDigits: 0 }).format(result.progress);
  const live =
    refusal?.kind === 'gate'
      ? t.notHere(GLYPH[refusal.gate], gates)
      : refusal?.kind === 'qubits'
        ? t.fixedQubits
        : refusal?.kind === 'start'
          ? text['rule.start']
          : result.hint
            ? text[result.hint]
            : null;

  return (
    <div className="section-view grid gap-6">
      <header className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" size="sm" className="-ml-3" onClick={() => go(null)}>
            <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M10 3.5 5.5 8l4.5 4.5" />
            </svg>
            {t.back}
          </Button>
          <span className="flex items-center gap-2.5">
            {(wasDone.current || result.done) && <Tag>{t.done}</Tag>}
            <span className="num text-sm text-ink-tertiary">{t.step(m.order, TOTAL)}</span>
          </span>
        </div>
        <h1 id="learn-title" data-view-title tabIndex={-1} className="heading outline-none">
          {text[`${id}.title`]}
        </h1>
        <div className="grid max-w-[68ch] gap-3 text-[0.9375rem] leading-relaxed text-pretty sm:text-base">
          <p className="text-ink-secondary">{text[`${id}.story`]}</p>
          <p className="text-ink">
            <strong className="font-semibold">{t.goal}</strong> {text[`${id}.goal`]}
          </p>
          <p className="cap num">{t.uses(gates)}</p>
        </div>
      </header>

      {locked ? (
        <Panel className="grid justify-items-start gap-4 p-5 sm:p-6">
          <p className="text-[0.9375rem] text-ink-secondary">{t.lockedLead}</p>
          <div className="flex flex-wrap gap-2">
            {requires(id).map((r, i) => (
              <Button key={r} variant={i === 0 ? 'primary' : 'line'} onClick={() => go(r)}>
                {text[`${r}.title`]}
              </Button>
            ))}
          </div>
        </Panel>
      ) : (
        <>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
            <div className="grid min-w-0 gap-6">
              <Composer circuit={circuit} step={step} onStep={setStep} onEdit={edit} gates={m.gates} fixedQubits locked={m.start} />
            </div>
            <div className="grid min-w-0 gap-6">
              <Panel className="grid gap-5 p-5">
                <div className="grid gap-2.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm text-ink-secondary">{t.match}</span>
                    <span className="num text-xl leading-none font-medium tracking-tight text-ink">{pct}</span>
                  </div>
                  <Meter value={result.progress} size="lg" label={t.match} />
                  <p aria-live="polite" className={cn('text-sm leading-snug text-pretty', !result.done && 'min-h-10', refusal ? 'text-ink' : 'text-ink-secondary')}>
                    {result.done ? null : live}
                  </p>
                </div>

                {result.done ? (
                  <div className="fade-in grid gap-4 border-t border-line pt-5">
                    <div className="grid gap-1.5">
                      <h2 className="title">{t.reached}</h2>
                      <p className="text-[0.9375rem] leading-relaxed text-pretty text-ink-secondary">{text[`${id}.did`]}</p>
                    </div>
                    <div className="grid justify-items-start gap-2">
                      {next ? (
                        <Button variant="primary" onClick={() => go(next)} className="max-w-full">
                          <span className="truncate">{t.goNext(text[`${next}.title`])}</span>
                        </Button>
                      ) : (
                        <Button variant="primary" onClick={() => go(null)}>
                          {t.toPath}
                        </Button>
                      )}
                      <span className="-ml-3 flex flex-wrap">
                        <ButtonLink variant="ghost" size="sm" href={shareHash(encode(circuit))}>
                          {t.openInBuild}
                        </ButtonLink>
                        <Button variant="ghost" size="sm" onClick={reset}>
                          {t.reset}
                        </Button>
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-3 border-t border-line pt-5">
                    {hints > 0 && (
                      <ol className="grid gap-2.5">
                        {HINTS.slice(0, hints).map((h, i) => (
                          <li key={h} className="fade-in grid grid-cols-[1.25rem_minmax(0,1fr)] gap-2 text-sm leading-snug text-pretty text-ink">
                            <span className="num text-ink-tertiary">{i + 1}</span>
                            {text[`${id}.${h}`]}
                          </li>
                        ))}
                      </ol>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {hints < HINTS.length && (
                        <Button variant="line" size="sm" onClick={() => setHints((n) => n + 1)}>
                          {hints === 0 ? t.hint : hints === 1 ? t.moreHint : t.showHow}
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={reset}>
                        {t.reset}
                      </Button>
                    </div>
                  </div>
                )}
              </Panel>
              <StatePanel circuit={circuit} step={step} />
            </div>
          </div>
          {m.needsChip && <RunPanel circuit={circuit} onResult={onRun} note={chipNote} />}
        </>
      )}
    </div>
  );
}
