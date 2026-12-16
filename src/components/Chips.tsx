const fmt = (x: number) => x.toLocaleString('en-US');

function chipColor(amount: number): string {
  if (amount >= 1000) return 'gold';
  if (amount >= 250) return 'black';
  if (amount >= 100) return 'green';
  if (amount >= 25) return 'red';
  return 'white';
}

export function ChipDisc({ color, size = 16, style }: { color: string; size?: number; style?: React.CSSProperties }) {
  return <span className={`chip chip-${color}`} style={{ width: size, height: size, ...style }} />;
}

/** A small stack of chips with the amount next to it. */
export function ChipStack({ amount, compact }: { amount: number; compact?: boolean }) {
  const color = chipColor(amount);
  const count = amount >= 500 ? 3 : amount >= 60 ? 2 : 1;
  return (
    <span className={`chip-stack ${compact ? 'compact' : ''}`}>
      <span className="chip-pile" style={{ height: 16 + (count - 1) * 3 }}>
        {Array.from({ length: count }).map((_, i) => (
          <ChipDisc key={i} color={color} style={{ position: 'absolute', left: 0, bottom: i * 3 }} />
        ))}
      </span>
      <span className="chip-amount num">{fmt(amount)}</span>
    </span>
  );
}
