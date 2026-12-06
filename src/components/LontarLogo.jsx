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
      <path d="M6.5 5.5h18.5l2 2.8-2 2.8H6.5L4.5 8.3Z" fill="#F2917B" fillOpacity="0.45" />
      <path d="M4.5 13h20.5l2.5 3.7-2.5 3.7H4.5l-2-3.7Z" fill="#F2917B" />
      <circle cx="7.8" cy="16.7" r="1.3" fill="#111215" />
      <path
        d="M12.8 14.5l4.4 2.2-4.4 2.2"
        fill="none"
        stroke="#111215"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M7 22.5h17.5l2 2.3-2 2.3H7l-2-2.3Z" fill="#E5C79C" />
    </svg>
  );
}
