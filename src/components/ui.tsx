import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import type { GameDef } from '@/lib/games';

/** The Chungle mark: a blacked-out rabbit face, one ink shape. */
export function Logo({ size = 30, color = '#161616' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <g fill={color}>
        <ellipse cx="23" cy="17" rx="6.5" ry="15" transform="rotate(-12 23 17)" />
        <ellipse cx="41" cy="17" rx="6.5" ry="15" transform="rotate(12 41 17)" />
        <ellipse cx="32" cy="42" rx="21" ry="19" />
      </g>
    </svg>
  );
}

export function Brand({ href = '/' }: { href?: string | null }) {
  const inner = (
    <>
      <Logo />
      <span className="display" style={{ fontSize: 18 }}>
        Chungle
      </span>
    </>
  );
  const style: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' };
  return href ? (
    <Link href={href} style={style} aria-label="Chungle home">
      {inner}
    </Link>
  ) : (
    <div style={style}>{inner}</div>
  );
}

export function Tag({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <span className="tag" style={style}>
      {children}
    </span>
  );
}

export function GameIcon({ game, size = 30 }: { game: GameDef | undefined; size?: number }) {
  const box: CSSProperties = {
    width: size,
    height: size,
    flexShrink: 0,
    borderRadius: 4,
    border: '1.5px solid #161616',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: game?.color ?? '#EAE8E3',
  };
  if (!game) return <span aria-hidden="true" style={box} />;
  if (game.icon) {
    return (
      <span aria-hidden="true" style={box}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={game.icon}
          alt=""
          width={size}
          height={size}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            imageRendering: game.slug === 'minecraftle' ? 'pixelated' : undefined,
          }}
        />
      </span>
    );
  }
  return (
    <span aria-hidden="true" style={{ ...box, fontSize: Math.round(size * 0.55), lineHeight: 1 }}>
      {game.emoji}
    </span>
  );
}

const AVATAR = ['#B9E0D2', '#FFC6DD', '#F2E3A0', '#BFD3F2', '#D9C8F0', '#E8CBA8', '#CFE3B5', '#F6CDB8', '#EAE8E3'];

/** Host is ink; everyone else gets a palette colour by join order. */
export function avatarColors(index: number, isHost: boolean): { bg: string; fg: string } {
  if (isHost) return { bg: '#161616', fg: '#FFFFFF' };
  return { bg: AVATAR[(index - 1 + AVATAR.length) % AVATAR.length], fg: '#161616' };
}

export function Avatar({
  name,
  bg,
  fg,
  size = 32,
  style,
}: {
  name: string;
  bg: string;
  fg: string;
  size?: number;
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: 2,
        background: bg,
        color: fg,
        fontWeight: 600,
        fontSize: Math.round(size * 0.44),
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...style,
      }}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function Hl({ children }: { children: ReactNode }) {
  return <span className="hl">{children}</span>;
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
