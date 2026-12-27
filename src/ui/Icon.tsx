const SHAPES = {
  calendar:
    'M4.5 4.5h11a1.5 1.5 0 0 1 1.5 1.5v9.5a1.5 1.5 0 0 1-1.5 1.5h-11a1.5 1.5 0 0 1-1.5-1.5V6a1.5 1.5 0 0 1 1.5-1.5zM3 8.5h14M7 2.5v4M13 2.5v4',
  clock: 'M2.5 10a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0 -15 0M10 5.800V10l2.800 1.800',
  check: 'M4 10.5l4 4 8-9',
  grip: 'M10 3v14M6.500 6.500L10 3l3.500 3.500M6.500 13.500L10 17l3.500-3.500',
  lock: 'M5.500 9h9a1.500 1.500 0 0 1 1.500 1.500v5a1.500 1.500 0 0 1-1.500 1.500h-9A1.500 1.500 0 0 1 4 15.500v-5A1.500 1.500 0 0 1 5.500 9zM7 9V6.500a3 3 0 0 1 6 0V9',
  minus: 'M4 10h12',
  repeat:
    'M4 9V8a2.5 2.5 0 0 1 2.5-2.5H16M13.5 3L16 5.5 13.5 8M16 11v1a2.5 2.5 0 0 1-2.5 2.5H4M6.5 17L4 14.5 6.5 12',
  reset: 'M4 10a6 6 0 1 0 2-4.5M6 2.500v3.200h3.200',
  ok: 'M2.5 10a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0 -15 0M6.500 10.200l2.400 2.400 4.600-5',
  plus: 'M10 4v12M4 10h12',
  trash: 'M3.5 5.5h13M8 5.500V3.500h4v2M5 5.500l.8 11h8.400l.8-11M8.500 8.500v5M11.500 8.500v5',
  warn: 'M10 3l7.500 13.500h-15zM10 8v4M10 14.200v.1',
  x: 'M5 5l10 10M15 5L5 15',
};

export type IconName = keyof typeof SHAPES;

export function Icon({ name, small }: { name: IconName; small?: boolean }) {
  return (
    <svg className={small ? 'icon small' : 'icon'} viewBox="0 0 20 20" aria-hidden="true">
      <path d={SHAPES[name]} />
    </svg>
  );
}
