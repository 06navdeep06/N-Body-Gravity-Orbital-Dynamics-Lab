/** The lab's mark, drawn rather than loaded so it is sharp and has no plate. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="146 110 340 340" className={className} fill="currentColor" aria-hidden="true">
      <path d="M152 123h243v47H152z" />
      <path
        fillRule="evenodd"
        d="M238 196h120a121 121 0 1 1-120 121zM285 243.500v73.500a73.500 73.500 0 1 0 73.500-73.500z"
      />
    </svg>
  );
}
