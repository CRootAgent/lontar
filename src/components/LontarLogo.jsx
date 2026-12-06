export default function LontarLogo({ size = 26, className = '' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
    >
      <path d="M6 5h4v16.5h10V25H4V21.5h2V5z" fill="#F2917B" />
      <path d="M16 9l7.5 6.5L16 22l-2.4-2.4 4.8-4.1-4.8-4.1L16 9z" fill="#F2917B" />
      <rect x="24.5" y="21.5" width="3.5" height="3.5" rx="0.8" fill="#E5C79C" />
    </svg>
  );
}
