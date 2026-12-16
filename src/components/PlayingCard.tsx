import { motion } from 'framer-motion';
import { Card, SUIT_SYMBOL, isRed, rankLabel, rankName, SUIT_NAME } from '../engine/cards';

interface Props {
  card?: Card | null;
  faceDown?: boolean;
  width?: number;
  highlight?: boolean;
  dim?: boolean;
  /** Corner-only layout for very small cards. */
  compact?: boolean;
  /** Animate a deal-in from this offset (px). */
  from?: { x: number; y: number };
  delay?: number;
  animate?: boolean;
  /** Flip in from face-down when first shown. */
  flipIn?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export function PlayingCard({
  card,
  faceDown = false,
  width = 56,
  highlight,
  dim,
  compact,
  from,
  delay = 0,
  animate = true,
  flipIn = false,
  className = '',
  style,
}: Props) {
  const showBack = faceDown || !card;
  const cls = [
    'card',
    card && isRed(card) ? 'red' : '',
    card ? `suit-${card.suit}` : '',
    showBack ? 'facedown' : '',
    highlight ? 'win' : '',
    dim ? 'dim' : '',
    compact ? 'compact' : '',
    className,
  ].join(' ');
  const label = showBack ? 'Face-down card' : `${rankName(card!.rank)} of ${SUIT_NAME[card!.suit]}`;

  const initial = !animate
    ? false
    : from
      ? { x: from.x, y: from.y, opacity: 0, scale: 0.7, rotateY: flipIn ? 180 : 0 }
      : flipIn
        ? { rotateY: 180, opacity: 1 }
        : { opacity: 0, y: 8 };

  return (
    <motion.div
      className={cls}
      role="img"
      aria-label={label}
      style={{ ['--w' as string]: `${width}px`, ...style }}
      initial={initial}
      animate={{ x: 0, y: highlight ? -6 : 0, opacity: 1, scale: 1, rotateY: 0 }}
      transition={{ delay, type: 'spring', stiffness: 260, damping: 26, mass: 0.8 }}
    >
      <div className={`card-face ${card && card.rank >= 11 && card.rank <= 13 ? 'court' : ''}`}>
        {card && (
          <>
            <div className="card-corner">
              <span className={`card-rank ${card.rank === 10 ? 'ten' : ''}`}>{rankLabel(card.rank)}</span>
              <span className="card-suit-sm">{SUIT_SYMBOL[card.suit]}</span>
            </div>
            <div className="card-pip">{SUIT_SYMBOL[card.suit]}</div>
          </>
        )}
      </div>
      <div className="card-back">
        <div className="mono">R</div>
      </div>
    </motion.div>
  );
}

export function CardRow({ cards, width = 44, gap = 4, highlight }: { cards: Card[]; width?: number; gap?: number; highlight?: (c: Card) => boolean }) {
  return (
    <div style={{ display: 'flex', gap, justifyContent: 'center', flexWrap: 'nowrap' }}>
      {cards.map((c, i) => (
        <PlayingCard key={`${c.rank}${c.suit}${i}`} card={c} width={width} animate={false} highlight={highlight?.(c)} dim={highlight ? !highlight(c) : false} />
      ))}
    </div>
  );
}
