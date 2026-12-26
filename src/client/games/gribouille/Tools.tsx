import { COLOURS, PAPER, SIZES } from '../../../games/gribouille/ink';
import { useI18n } from '../../i18n';

export interface Tool {
  colour: number;
  size: number;
  kind: 'draw' | 'erase' | 'fill';
}
const ICON = {
  erase: 'M15.6 4.2 20 8.6a2 2 0 0 1 0 2.8L12.4 19H21v2H8.2l-4.4-4.400a2 2 0 0 1 0-2.800l9-9.600a2 2 0 0 1 2.800 0ZM9 19l3-3-5-5-1.800 1.900a2 2 0 0 0 0 2.800L8.500 19Z',
  fill: 'M8.300 2.700 6.900 4.100l2.300 2.300-5.500 5.500a2 2 0 0 0 0 2.800l5.100 5.100a2 2 0 0 0 2.800 0l7.700-7.700ZM5.500 12.800l5.100-5.100 5.100 5.100ZM20 14s-2.200 2.700-2.200 4.300a2.200 2.200 0 0 0 4.400 0C22.200 16.700 20 14 20 14Z',
  undo: 'M10 9V4L2.500 11.500 10 19v-5c5 0 8.500 1.700 11 5.500C20 13.500 16.500 9.500 10 9Z',
  clear: 'M6 7h12l-1 14H7L6 7Zm3-4h6l1 2h4v2H4V5h4l1-2Z',
};
const Ico = ({ d }: { d: keyof typeof ICON }) => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path d={ICON[d]} fill="currentColor" fillRule="evenodd" />
  </svg>
);

/** A row of coloured pencils and the few tools an artist needs. */
export function Tools({ tool, setTool, undo, clear, blank }: { tool: Tool; setTool(t: Tool): void; undo(): void; clear(): void; blank: boolean }) {
  const { t } = useI18n();
  const g = (k: string, p?: Record<string, number>) => t('gribouille.' + k, p);
  return (
    <div className="gr-tools" data-testid="gr-tools">
      <div className="gr-pencils" role="radiogroup" aria-label={g('tool.colour', { n: tool.colour + 1 })}>
        {COLOURS.slice(0, PAPER).map((c, i) => {
          const on = tool.colour === i && tool.kind !== 'erase';
          return (
            <button key={c} type="button" role="radio" aria-checked={on} aria-label={g('tool.colour', { n: i + 1 })} className={'gr-pencil' + (on ? ' is-on' : '')} style={{ ['--c' as any]: c }} onClick={() => setTool({ ...tool, colour: i, kind: tool.kind === 'fill' ? 'fill' : 'draw' })} data-testid={'gr-c' + i}>
              <i />
            </button>
          );
        })}
      </div>
      <div className="gr-kit">
        <button type="button" className={'gr-tool' + (tool.kind === 'erase' ? ' is-on' : '')} aria-pressed={tool.kind === 'erase'} aria-label={g('tool.erase')} title={g('tool.erase')} onClick={() => setTool({ ...tool, kind: tool.kind === 'erase' ? 'draw' : 'erase' })} data-testid="gr-erase">
          <Ico d="erase" />
        </button>
        <button type="button" className={'gr-tool' + (tool.kind === 'fill' ? ' is-on' : '')} aria-pressed={tool.kind === 'fill'} aria-label={g('tool.fill')} title={g('tool.fill')} onClick={() => setTool({ ...tool, kind: tool.kind === 'fill' ? 'draw' : 'fill' })} data-testid="gr-fill">
          <Ico d="fill" />
        </button>
        <span className="gr-sizes">
          {SIZES.map((s, i) => (
            <button key={s} type="button" className={'gr-size' + (tool.size === i ? ' is-on' : '')} aria-pressed={tool.size === i} aria-label={g('tool.size', { n: i + 1 })} onClick={() => setTool({ ...tool, size: i, kind: tool.kind === 'fill' ? 'draw' : tool.kind })} data-testid={'gr-s' + i}>
              <i style={{ width: 5 + i * 5, height: 5 + i * 5 }} />
            </button>
          ))}
        </span>
        <button type="button" className="gr-tool" disabled={blank} aria-label={g('tool.undo')} title={g('tool.undo')} onClick={undo} data-testid="gr-undo">
          <Ico d="undo" />
        </button>
        <button type="button" className="gr-tool" disabled={blank} aria-label={g('tool.clear')} title={g('tool.clear')} onClick={clear} data-testid="gr-clear">
          <Ico d="clear" />
        </button>
      </div>
    </div>
  );
}
