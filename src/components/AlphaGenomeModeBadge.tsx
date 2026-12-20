import type {AlphaGenomeMode} from '../types';

interface AlphaGenomeModeBadgeProps {
  mode: AlphaGenomeMode;
}

const MODE_STYLES: Record<
  AlphaGenomeMode,
  {classes: string; symbol: string; title: string}
> = {
  live: {
    classes: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    symbol: '●',
    title: 'Live AlphaGenome dna_client scoring',
  },
  cache: {
    classes: 'border-blue-300 bg-blue-50 text-blue-900',
    symbol: '◆',
    title: 'Precomputed score loaded from samples/cache',
  },
  fallback_no_key: {
    classes: 'border-amber-300 bg-amber-50 text-amber-900',
    symbol: '▲',
    title: 'ALPHAGENOME_API_KEY not configured; fallback_no_key',
  },
};

export function AlphaGenomeModeBadge({mode}: AlphaGenomeModeBadgeProps) {
  const style = MODE_STYLES[mode] || MODE_STYLES.fallback_no_key;
  return (
    <span
      title={style.title}
      className={`inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono text-[11px] font-medium leading-tight whitespace-nowrap shrink-0 ${style.classes}`}
    >
      <span aria-hidden="true">{style.symbol}</span>
      <span>{mode}</span>
    </span>
  );
}
