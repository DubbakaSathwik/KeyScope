export function LogoMark({ size, animated = false }: { size: number; animated?: boolean }) {
  return (
    <svg
      className={animated ? "draw" : undefined}
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      stroke="#0A0A0A"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <rect x="1" y="1" width="26" height="26" rx="8" />
      <circle cx="11" cy="14" r="4" />
      <path d="M15 14h8M20 14v4" />
    </svg>
  );
}

function Small({ d }: { d: string }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#fff"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

export const IconUpload = () => <Small d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" />;
export const IconFile = () => <Small d="M6 3h8l4 4v14H6zM14 3v4h4" />;
