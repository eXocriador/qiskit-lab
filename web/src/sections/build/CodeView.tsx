import { cn } from '../../ui/kit';
import { useMemo, useState } from 'react';
import type { Circuit } from '../../quantum/circuit';
import { fromQasm, toQasm, type QasmError } from '../../quantum/qasm';
import { toQiskit } from '../../quantum/qiskit';
import { Button, Panel } from '../../ui';
import { useLabT } from './i18n';

const TABS = ['qasm', 'qiskit'] as const;
type Tab = (typeof TABS)[number];

/** The same circuit as text. QASM is editable: text that parses becomes the circuit. */
export function CodeView({ circuit, onEdit }: { circuit: Circuit; onEdit: (c: Circuit, tag?: string) => void }) {
  const t = useLabT();
  const [tab, setTab] = useState<Tab>('qasm');
  // What is being typed, kept only while the circuit is still the one this text produced.
  const [draft, setDraft] = useState<{ text: string; from: Circuit; error: QasmError | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const qasm = useMemo(() => toQasm(circuit), [circuit]);
  const qiskit = useMemo(() => toQiskit(circuit), [circuit]);
  const live = draft && draft.from === circuit ? draft : null;
  const text = tab === 'qasm' ? (live?.text ?? qasm) : qiskit;

  function type(value: string) {
    const parsed = fromQasm(value);
    if (parsed.ok) {
      setDraft({ text: value, from: parsed.circuit, error: null });
      onEdit(parsed.circuit, 'qasm');
    } else {
      setDraft({ text: value, from: circuit, error: parsed.error });
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the text stays selectable */
    }
  }

  const rows = Math.min(22, Math.max(8, text.split('\n').length));
  const box = 'num w-full rounded-control bg-sunken px-3.5 py-3 text-[0.8125rem] leading-6 text-ink shadow-[inset_0_0_0_1px_var(--line)]';

  return (
    <Panel className="grid gap-3.5 p-4 sm:p-6" role="region" aria-labelledby="build-code">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id="build-code" className="title mr-auto">{t.code}</h2>
        <div role="tablist" aria-labelledby="build-code" className="inline-flex rounded-[0.625rem] bg-sunken p-[3px] shadow-[inset_0_0_0_1px_var(--line)]">
          {TABS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              id={`build-tab-${k}`}
              aria-selected={k === tab}
              aria-controls="build-code-panel"
              onClick={() => setTab(k)}
              className={cn(
                'relative min-h-[2.125rem] rounded-[0.4375rem] px-3 text-sm whitespace-nowrap transition-colors before:absolute before:inset-x-0 before:-inset-y-[3px] focus-visible:outline-2 focus-visible:outline-focus',
                k === tab ? 'bg-key font-medium text-ink shadow-[inset_0_0_0_1px_var(--line)]' : 'text-ink-secondary hover:text-ink',
              )}
            >
              {t[`code_${k}`]}
            </button>
          ))}
        </div>
        <Button onClick={copy} aria-live="polite">{copied ? t.copied : t.copy}</Button>
      </div>
      <div id="build-code-panel" role="tabpanel" aria-labelledby={`build-tab-${tab}`} className="grid gap-2">
        {tab === 'qasm' ? (
          <>
            <textarea
              value={text}
              onChange={(e) => type(e.target.value)}
              spellCheck={false}
              wrap="off"
              autoCapitalize="off"
              autoCorrect="off"
              rows={rows}
              aria-label={t.code_qasm}
              aria-invalid={!!live?.error}
              className={cn(box, 'resize-y shadow-[inset_0_0_0_1px_var(--line-field)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus', live?.error && 'shadow-[inset_0_0_0_1px_var(--critical)]')}
            />
            <p className={cn('min-h-5 text-[0.8125rem]', live?.error ? 'text-critical' : 'text-ink-tertiary')} role={live?.error ? 'alert' : undefined}>
              {live?.error ? t.qasmError(live.error.line, live.error.message) : t.qasmEdit}
            </p>
          </>
        ) : (
          // Long lines scroll sideways: the tab stop lets a keyboard scroll them (axe scrollable-region-focusable).
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          <pre className={cn(box, 'overflow-x-auto')} tabIndex={0}>
            {qiskit}
          </pre>
        )}
      </div>
    </Panel>
  );
}
