import { ChipGlow } from '../../components/ChipGlow';
import { paths, type Device } from '../observatory/api';
import { useData } from '../observatory/useData';
import { useLabT } from './i18n';
import { Tooltip } from '../../ui/tooltip';

/** The whole chip with the qubits this run used lit up: filled for the circuit's own, outlined for routing helpers. */
export function RunMap({ device, physical, layout }: { device: string; physical: number[]; layout: number[] }) {
  const t = useLabT();
  const { data } = useData<Device>(paths.device(device));
  const helpers = physical.filter((q) => !layout.includes(q)).length;
  return (
    <div className="grid content-start gap-4">
      {data && <ChipGlow device={data} used={{ all: physical, own: layout }} label={t.ranOn(device)} className="fade-in" />}
      <Tooltip text={t.physicalHint(layout.map((p, i) => `q${i}→${p}`).join(', '))}>
        <p className="text-sm text-pretty text-ink-secondary">
          {t.ranOnQubits('')}
          <span className="num text-[0.84375rem] text-ink">{layout.join(', ')}</span>
          {helpers > 0 && `, ${t.helpers(helpers)}`}
        </p>
      </Tooltip>
    </div>
  );
}
