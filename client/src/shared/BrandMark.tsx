export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <svg
      className={`brand-mark ${className}`.trim()}
      viewBox="0 0 28 28"
      width="24"
      height="24"
      aria-hidden="true"
      focusable="false"
      fill="currentColor"
    >
      <ellipse cx="6.2" cy="10.5" rx="2.5" ry="3.2" transform="rotate(-18 6.2 10.5)" />
      <ellipse cx="11.4" cy="6.3" rx="2.6" ry="3.4" transform="rotate(-6 11.4 6.3)" />
      <ellipse cx="17.1" cy="6.4" rx="2.6" ry="3.4" transform="rotate(7 17.1 6.4)" />
      <ellipse cx="22" cy="10.6" rx="2.5" ry="3.2" transform="rotate(18 22 10.6)" />
      <path d="M14 12.4c-4.4 0-8 3.3-8 7 0 2.5 1.8 4 4.3 4 1.5 0 2.5-.6 3.7-.6s2.2.6 3.7.6c2.5 0 4.3-1.5 4.3-4 0-3.7-3.6-7-8-7z" />
    </svg>
  );
}
