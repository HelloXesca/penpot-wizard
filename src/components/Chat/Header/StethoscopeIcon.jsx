// Stethoscope ("doctor") icon for the File hierarchy header button. Heroicons has none, so this one is
// drawn to match Heroicons 24/outline: 24x24 grid, 1.5 stroke, round caps and joins, currentColor.
function StethoscopeIcon({ className, ...props }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 3h2m6 0h2M5 3v5a4 4 0 0 0 8 0V3M9 12v3a5 5 0 0 0 10 0v-2" />
      <circle cx="19" cy="11" r="2" />
    </svg>
  );
}

export default StethoscopeIcon;
