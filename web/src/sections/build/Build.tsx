import { useCallback, useEffect, useRef, useState } from 'react';
import { depth, emptyCircuit, MAX_QUBITS, type Circuit } from '../../quantum/circuit';
import { decode, encode } from '../../quantum/share';
import { LIBRARY, type LibraryId } from '../../quantum/library';
import { libraryHash, shareHash, type Pin } from '../../shell';
import { Button, ButtonLink, Panel, Segmented } from '../../ui';
import { useLibraryText } from '../library/i18n';
import { CodeView } from './CodeView';
import { Composer } from './Composer';
import { commit, redo, start, undo, type History } from './history';
import { useLabT } from './i18n';
import { chain, PRESET, PRESET_ITEM, PRESETS, same } from './presets';
import { RunPanel } from './RunPanel';
import { StatePanel } from './StatePanel';

const DRAFT = 'qiskit-lab.build.circuit';

function loadDraft(): Circuit | null {
  try {
    const code = localStorage.getItem(DRAFT);
    return code ? decode(code) : null;
  } catch {
    return null;
  }
}

/** `pin` (a chain picked on a chip page) and `code` (a shared circuit) come from the URL. */
export function Build({ pin, code, onPin }: { pin: Pin | null; code: string | null; onPin: (pin: Pin | null) => void }) {
  const t = useLabT();
  const x = useLibraryText();
  const [hist, setHist] = useState<History>(() => start((code ? decode(code) : null) ?? loadDraft() ?? PRESET.twins));
  const [step, setStep] = useState<number | null>(null);
  const [shared, setShared] = useState(false);
  const circuit = hist.now;
  const root = useRef<HTMLElement>(null);

  const edit = useCallback((c: Circuit, tag?: string) => setHist((h) => commit(h, c, tag ?? null)), []);
  const replace = useCallback((c: Circuit) => {
    setStep(null);
    setHist((h) => commit(h, c));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT, encode(circuit));
    } catch {
      /* private mode */
    }
  }, [circuit]);
  // A step past the end of a circuit that just got shorter means "the whole circuit".
  useEffect(() => {
    setStep((s) => (s !== null && s >= depth(circuit) ? null : s));
  }, [circuit]);

  const seenCode = useRef(code);
  useEffect(() => {
    // Leaving the link (for the library, say) lets the same link open the same circuit again.
    if (!code) seenCode.current = null;
    if (!code || code === seenCode.current) return;
    seenCode.current = code;
    const c = decode(code);
    if (c) replace(c);
  }, [code, replace]);

  const pinKey = pin ? `${pin.device}:${pin.layout.join(',')}` : '';
  const pinQubits = pin ? Math.min(pin.layout.length, MAX_QUBITS) : 0;
  const seenPin = useRef('');
  useEffect(() => {
    if (!pinKey || pinKey === seenPin.current) return;
    seenPin.current = pinKey;
    setHist((h) => (h.now.qubits === pinQubits ? h : commit(h, chain(pinQubits))));
  }, [pinKey, pinQubits]);

  function onKey(e: React.KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const el = e.target as HTMLElement;
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === 'z' || k === 'y') {
      e.preventDefault();
      setHist(k === 'y' || e.shiftKey ? redo : undo);
    }
  }

  async function share() {
    const hash = shareHash(encode(circuit));
    try {
      await navigator.clipboard.writeText(`${location.origin}${location.pathname}${hash}`);
    } catch {
      // Clipboard blocked: the address bar carries the link instead.
      history.replaceState(null, '', hash);
    }
    setShared(true);
    setTimeout(() => setShared(false), 1800);
  }

  const active = PRESETS.find((p) => same(PRESET[p], circuit)) ?? (circuit.ops.length === 0 ? 'empty' : null);
  const known: LibraryId | null = active && active !== 'empty' ? PRESET_ITEM[active] : (LIBRARY.find((i) => same(i.circuit, circuit))?.id ?? null);

  return (
    // Ctrl/Cmd+Z and Y from any control inside the composer: the keys bubble here from focusable children.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section ref={root} className="grid min-w-0 gap-5" aria-labelledby="build-title" onKeyDown={onKey}>
      <div className="grid min-w-0 gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3">
          <h1 id="build-title" className="heading">{t.title}</h1>
          <Segmented
            hideLabel
            label={t.presets}
            value={active}
            options={([...PRESETS, 'empty'] as const).map((p) => [p, t[`preset_${p}`]] as const)}
            onChange={(p) => replace(p === 'empty' ? emptyCircuit(Math.min(circuit.qubits, 3)) : PRESET[p])}
          />
          <ButtonLink href={libraryHash()} className="max-sm:hidden">{t.allCircuits}</ButtonLink>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 max-sm:w-full sm:ml-auto">
            <ButtonLink href={libraryHash()} className="mr-auto sm:hidden">{t.allCircuits}</ButtonLink>
            <Button variant="ghost" disabled={hist.past.length === 0} onClick={() => setHist(undo)}>{t.undo}</Button>
            <Button variant="ghost" disabled={hist.future.length === 0} onClick={() => setHist(redo)}>{t.redo}</Button>
            <Button className="ml-1" onClick={share} aria-live="polite">{shared ? t.shared : t.share}</Button>
          </div>
        </div>
        {known && (
          <p className="max-w-[92ch] text-[0.9375rem] leading-normal text-pretty text-ink-secondary">
            {active && active !== 'empty' ? (
              <>
                <b className="font-medium text-ink">{t[`preset_${active}`]}.</b> {t[`note_${active}`]}
              </>
            ) : (
              <>
                <b className="font-medium text-ink">{x(`${known}.name`)}.</b> {x(`${known}.what`)}
              </>
            )}{' '}
            <a href={libraryHash(known)} className="rounded-sm font-medium whitespace-nowrap text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-focus">
              {t.aboutCircuit}
            </a>
          </p>
        )}
      </div>

      <Panel className="grid lg:grid-cols-[minmax(0,1fr)_19.5rem]">
        <Composer circuit={circuit} step={step} onStep={setStep} onEdit={edit} />
        <div className="border-t border-line lg:border-t-0 lg:border-l">
          <StatePanel circuit={circuit} step={step} />
        </div>
      </Panel>

      <RunPanel circuit={circuit} pin={pin} onPin={onPin} />
      <CodeView circuit={circuit} onEdit={edit} />
    </section>
  );
}
