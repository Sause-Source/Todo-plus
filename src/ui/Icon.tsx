const SHAPES = {
  minus: 'M4 10h12',
  plus: 'M10 4v12M4 10h12',
  trash: 'M3.5 5.5h13M8 5.500V3.500h4v2M5 5.500l.8 11h8.400l.8-11M8.500 8.500v5M11.500 8.500v5',
  warn: 'M10 3l7.500 13.500h-15zM10 8v4M10 14.200v.1',
  x: 'M5 5l10 10M15 5L5 15',
};

export function Icon({ name, small }: { name: keyof typeof SHAPES; small?: boolean }) {
  return (
    <svg className={small ? 'icon small' : 'icon'} viewBox="0 0 20 20" aria-hidden="true">
      <path d={SHAPES[name]} />
    </svg>
  );
}
