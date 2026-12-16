export type AvatarKind = 'you' | 'shark' | 'professor' | 'wildcard';

export interface BotProfile {
  id: 'shark' | 'professor' | 'wildcard';
  name: string;
  title: string;
  blurb: string;
  ring: string;
  ring2: string;
}

export const BOTS: BotProfile[] = [
  {
    id: 'shark',
    name: 'Marco',
    title: 'The Shark',
    blurb: 'Aggressive. Raises often, knows his starting hands and applies pressure.',
    ring: '#3f7fb8',
    ring2: '#9cc6ec',
  },
  {
    id: 'professor',
    name: 'Eleanor',
    title: 'The Professor',
    blurb: 'Patient and tight. Plays few hands, prefers strong ones and avoids needless risks.',
    ring: '#b08a45',
    ring2: '#ecd08f',
  },
  {
    id: 'wildcard',
    name: 'Jax',
    title: 'The Wildcard',
    blurb: 'Unpredictable. Mixes aggression and passivity, and bluffs when you least expect it.',
    ring: '#a34a6a',
    ring2: '#f0a6c0',
  },
];

function Glyph({ kind }: { kind: AvatarKind }) {
  switch (kind) {
    case 'shark':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 17c3.2 0 4.6-1.2 6.2-3.4C11.4 10.4 12.5 6 13 3c1.6 2.8 4.4 7.6 4.9 11 .2 1.4.9 2.5 2.1 3" />
          <path d="M2 20.5c1.4 0 1.9-.9 3.2-.9s1.8.9 3.2.9 1.9-.9 3.2-.9 1.8.9 3.2.9 1.9-.9 3.2-.9 1.8.9 3 .9" />
        </svg>
      );
    case 'professor':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="6.5" cy="14" r="3.6" />
          <circle cx="17.5" cy="14" r="3.6" />
          <path d="M10.1 13.4c1.2-.8 2.6-.8 3.8 0" />
          <path d="M2.9 13.2 2 9.5M21.1 13.2 22 9.5" />
          <path d="M7 6.5 12 4l5 2.5-5 2.5z" />
        </svg>
      );
    case 'wildcard':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2.5 14.2 9l6.8.2-5.4 4.1 1.9 6.6L12 16l-5.5 3.9 1.9-6.6L3 9.2 9.8 9z" />
          <circle cx="12" cy="11.6" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="8.5" r="4" />
          <path d="M4 21c1.2-4 4.3-6 8-6s6.8 2 8 6" />
        </svg>
      );
  }
}

export function Avatar({ kind, size = 44, active }: { kind: AvatarKind; size?: number; active?: boolean }) {
  const bot = BOTS.find((b) => b.id === kind);
  const ring = bot?.ring ?? '#cfaa62';
  const ring2 = bot?.ring2 ?? '#ecd08f';
  return (
    <div
      className={`avatar ${active ? 'active' : ''}`}
      style={{ width: size, height: size, ['--ring' as string]: ring, ['--ring-2' as string]: ring2 }}
      aria-hidden
    >
      <Glyph kind={kind} />
    </div>
  );
}
