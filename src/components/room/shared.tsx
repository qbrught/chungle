import { Brand, GameIcon } from '@/components/ui';
import { getGame, METRIC_LABEL, type Metric } from '@/lib/games';

export function TopBar({ code, right }: { code: string; right?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <Brand />
      {right ?? (
        <span className="mono" style={{ fontSize: 13, letterSpacing: '0.15em' }}>
          {code}
        </span>
      )}
    </div>
  );
}

/** The map as a row of tiles: logo, name, metric. Wraps past four games. */
export function MapTiles({ legs }: { legs: { position: number; game_slug: string; rank_by: Metric }[] }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${Math.min(legs.length, 4)}, minmax(0, 1fr))`,
        gap: 8,
      }}
    >
      {legs.map((l) => {
        const g = getGame(l.game_slug);
        return (
          <div
            key={l.position}
            className="card"
            style={{
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 6,
              padding: '10px 4px',
            }}
          >
            <GameIcon game={g} size={32} />
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                maxWidth: '100%',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {g?.short}
            </span>
            <span className="mono muted" style={{ fontSize: 11 }}>
              {METRIC_LABEL[l.rank_by]}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function plural(n: number, one: string, many = one + 's') {
  return `${n} ${n === 1 ? one : many}`;
}
