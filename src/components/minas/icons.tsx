// The two drawings of Campo Minado: a scarf tied to a stake and an old rusty land mine.

export function FlagIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <ellipse cx="13" cy="28.4" rx="8.5" ry="2.4" fill="#5b3716" opacity="0.55" />
      <path d="M11.6 28.5 12 4.2q1.5-1.6 3 0l.4 24.3z" fill="#a9713a" stroke="#5b3716" strokeWidth="1" strokeLinejoin="round" />
      <path d="M15 5.4c4.6-2.6 7.4 1.7 12.6-.5-1.8 3.4-1.4 5.3.5 8.6-5.3 2-8.200-2-13.100.7z" fill="#dc2626" stroke="#7f1d1d" strokeWidth="1.1" strokeLinejoin="round" />
      <g fill="#fff">
        <circle cx="18.600" cy="8.100" r="1.100" />
        <circle cx="22.400" cy="10.200" r="1.100" />
        <circle cx="24.700" cy="7.400" r="0.900" />
      </g>
    </svg>
  );
}

export function MineIcon({ className = "", lit = false }: { className?: string; lit?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      {lit && <path d="m16 0 3 6 6-3-1 7 8 1-6 5 6 5-8 1 1 7-6-3-3 6-3-6-6 3 1-7-8-1 6-5-6-5 8-1-1-7 6 3z" fill="#fbbf24" />}
      <g stroke="#292524" strokeWidth="2.600" strokeLinecap="round">
        <path d="M16 4.500v4M5.500 9.500l3 2.600M26.500 9.500l-3 2.600M4.500 19h3.500M27.500 19H24" />
      </g>
      <ellipse cx="16" cy="18.500" rx="9.600" ry="8.600" fill="#44403c" stroke="#1c1917" strokeWidth="1.300" />
      <path d="M6.600 17.200q9.400 4.600 18.800 0v3.400q-9.400 4.600-18.800 0z" fill="#b45309" />
      <path d="M10.200 14.300q2-3.300 5.400-3.300" stroke="#d6d3d1" strokeWidth="1.500" strokeLinecap="round" fill="none" opacity="0.8" />
      <g fill="#fcd34d">
        <circle cx="10.500" cy="20.300" r="1" />
        <circle cx="16" cy="21.200" r="1" />
        <circle cx="21.500" cy="20.300" r="1" />
      </g>
      <circle cx="16" cy="5" r="2" fill="#dc2626" />
    </svg>
  );
}
