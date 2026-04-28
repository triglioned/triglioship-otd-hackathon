export function TriglioLogo({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 80 66"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      aria-label="TriglioShip mullet rider"
    >
      <rect x="44" y="4" width="16" height="18" rx="2" fill="#f59e0b" stroke="#b45309" strokeWidth="0.8" />
      <rect x="44" y="4" width="16" height="3" fill="#d97706" />
      <text
        x="52"
        y="17"
        fontSize="9"
        fontWeight="700"
        fill="white"
        textAnchor="middle"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        T
      </text>
      <path
        d="M 45 22 Q 40 28 38 32"
        stroke="#b45309"
        strokeWidth="1.4"
        fill="none"
        strokeLinecap="round"
      />

      <ellipse cx="38" cy="38" rx="26" ry="10" fill="#ef4444" />
      <path d="M 62 38 L 74 30 L 74 46 Z" fill="#b91c1c" />
      <path d="M 32 28 L 38 22 L 44 28 Z" fill="#dc2626" />
      <path d="M 32 48 L 38 54 L 44 48 Z" fill="#dc2626" />
      <ellipse cx="38" cy="42" rx="22" ry="3" fill="#fca5a5" opacity="0.55" />
      <line x1="62" y1="38" x2="62" y2="42" stroke="#7f1d1d" strokeWidth="0.8" />

      <circle cx="22" cy="36" r="3" fill="white" />
      <circle cx="22" cy="36" r="1.7" fill="#0f172a" />
      <circle cx="22.7" cy="35.4" r="0.6" fill="white" />

      <path
        d="M 13 40 Q 16 42 19 40"
        stroke="#7f1d1d"
        strokeWidth="1.1"
        fill="none"
        strokeLinecap="round"
      />

      <path
        d="M 14 42 Q 8 50 4 64"
        stroke="#7f1d1d"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M 17 43 Q 14 52 10 65"
        stroke="#7f1d1d"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
      />

      <path
        d="M 14 30 Q 14 18 26 16 Q 36 16 38 24 L 38 30 Z"
        fill="#1e3a8a"
      />
      <rect x="14" y="26" width="24" height="2.5" fill="#fbbf24" />
      <ellipse cx="22" cy="20" rx="4" ry="1.8" fill="#60a5fa" opacity="0.55" />
    </svg>
  );
}
