import Link from 'next/link';
import { CodeForm, TodayTag } from '@/components/landing/CodeForm';
import { GameIcon, Logo, Tag } from '@/components/ui';
import { GAME_BY_SLUG, GAMES } from '@/lib/games';
import styles from './landing.module.css';

const SAMPLE_MAP = [
  { slug: 'krillion', metric: 'Score' },
  { slug: 'wordle', metric: 'Guesses' },
  { slug: 'connections', metric: 'Time' },
] as const;

const STEPS = [
  ['Build a map', 'Pick games and put them in order.'],
  ['Share the code', 'Friends join by link or a 4-letter code.'],
  ['Race on one clock', 'Your timer starts when you open each game.'],
  ['Paste your result', 'Hit Share in the game. We read it.'],
  ['Results stay sealed', 'Nobody sees placings until everyone is done.'],
  ['Reveal and brag', 'Points per game, a podium, a card for the chat.'],
];

export default function Landing() {
  return (
    <div className={`page wide ${styles.landing}`}>
      <nav style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Logo />
          <span className="display" style={{ fontSize: 18 }}>
            Chungle
          </span>
        </div>
        <div style={{ display: 'flex', gap: 14, fontSize: 13, fontWeight: 500 }}>
          <a href="#how">How it works</a>
          <a href="#games">Games</a>
        </div>
      </nav>

      <div className={styles.hero}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <TodayTag />
          <h1 className={`display ${styles.h1}`}>
            Race your friends through today&apos;s <span className="hl">daily games.</span>
          </h1>
          <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5 }} className="body-c">
            Pick a map, share the link, and play head to head. We keep the clock, read your share text and crown a
            winner.
          </p>
          <div className={styles.ctaDesk}>
            <Cta />
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <Tag>Tonight&apos;s map</Tag>
            <span className="mono muted" style={{ fontSize: 12 }}>
              3 games
            </span>
          </div>
          {SAMPLE_MAP.map((m, i) => (
            <div key={m.slug} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="mono muted" style={{ fontSize: 12, width: 18 }}>
                {String(i + 1).padStart(2, '0')}
              </span>
              <GameIcon game={GAME_BY_SLUG[m.slug]} size={30} />
              <span style={{ flex: 1, fontSize: 15, fontWeight: 600 }}>{GAME_BY_SLUG[m.slug].short}</span>
              <span
                style={{
                  height: 26,
                  padding: '0 8px',
                  borderRadius: 2,
                  background: '#FFC6DD',
                  border: '1.5px solid #161616',
                  fontSize: 12,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                {m.metric}
              </span>
            </div>
          ))}
        </div>

        <div className={styles.ctaPhone}>
          <Cta />
        </div>
      </div>

      <section id="how" className={styles.section}>
        <h2 className="display" style={{ margin: 0, fontSize: 30 }}>
          <span className="hl">How it works</span>
        </h2>
        <div className={styles.steps}>
          {STEPS.map(([title, text], i) => (
            <div key={title} style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              <span
                className="mono"
                style={{
                  width: 32,
                  height: 32,
                  flexShrink: 0,
                  borderRadius: 2,
                  background: '#FFC6DD',
                  border: '1.5px solid #161616',
                  fontSize: 13,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {i + 1}
              </span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 15, fontWeight: 600 }}>{title}</span>
                <span className="body-c" style={{ fontSize: 14, lineHeight: 1.45 }}>
                  {text}
                </span>
              </div>
            </div>
          ))}
        </div>
        <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: '#57534C' }}>
          <span aria-hidden="true">➡️ </span>
          <a
            href="https://www.instagram.com/reel/DfcBxq5RDK1/?lqvp=ZDZqdHB3Zmc3aDM2"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#57534C', textDecoration: 'underline', textUnderlineOffset: 3 }}
          >
            Inspired by
          </a>
        </p>
      </section>

      <section id="games" className={styles.section}>
        <h2 className="display" style={{ margin: 0, fontSize: 30 }}>
          <span className="hl">Games</span>
        </h2>
        <span className="body-c" style={{ fontSize: 14 }}>
          Eight at launch. Every game ranks on its own measure, then placings become points.
        </span>
        <div className={styles.games}>
          {GAMES.map((g) => (
            <div key={g.slug} className="card" style={{ display: 'flex', gap: 12, padding: 14 }}>
              <GameIcon game={g} size={40} />
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 16, fontWeight: 600 }}>{g.name}</span>
                <span className="body-c" style={{ fontSize: 13 }}>
                  Ranks by {g.rankNote} · Fail: {g.failNote}
                </span>
                <a
                  href={g.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    textDecoration: 'underline',
                    textDecorationColor: '#FFC6DD',
                    textUnderlineOffset: 3,
                  }}
                >
                  {g.host}
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>

      <footer
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          paddingTop: 16,
          borderTop: '1px solid #DEDACF',
          fontSize: 12,
          lineHeight: 1.5,
        }}
        className="muted"
      >
        <span>Chungle isn&apos;t affiliated with any of these games. Logos belong to their owners.</span>
        <span>Rooms delete themselves 30 minutes after they finish.</span>
      </footer>
    </div>
  );
}

function Cta() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <Link href="/create" className="btn-primary">
        Start a Chungle
      </Link>
      <CodeForm />
    </div>
  );
}
