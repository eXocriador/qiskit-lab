import { useEffect, useState } from 'react';
import type { LibraryId } from '../../quantum/library';
import type { Pin } from '../../shell';
import { Library } from '../library/Library';
import { Build } from './Build';

/** Build and its library share the section: each mounts on first visit and stays, hidden, so neither loses its state. */
export function BuildArea({ library, pin, code, onPin }: { library: LibraryId | 'index' | null; pin: Pin | null; code: string | null; onPin: (pin: Pin | null) => void }) {
  const inLibrary = library !== null;
  const [seen, setSeen] = useState({ build: !inLibrary, library: inLibrary });
  const [lastItem, setLastItem] = useState<LibraryId | 'index'>(library ?? 'index');
  useEffect(() => {
    setSeen((s) => (inLibrary ? (s.library ? s : { ...s, library: true }) : s.build ? s : { ...s, build: true }));
    if (library) setLastItem(library);
  }, [inLibrary, library]);
  const [mode, setMode] = useState(inLibrary);
  useEffect(() => {
    if (mode === inLibrary) return;
    setMode(inLibrary);
    scrollTo({ top: 0 });
  }, [inLibrary, mode]);

  return (
    <>
      {(seen.build || !inLibrary) && (
        <div hidden={inLibrary} className="min-w-0">
          <Build pin={pin} code={code} onPin={onPin} />
        </div>
      )}
      {(seen.library || inLibrary) && (
        <div hidden={!inLibrary} className="min-w-0">
          <Library id={library ?? lastItem} />
        </div>
      )}
    </>
  );
}
