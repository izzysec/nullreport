function Logo({ size = 24, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <path d="M10 10 H30 V20 H20 V80 H30 V90 H10 V10Z" fill="currentColor" />
      <path d="M90 10 H70 V20 H80 V80 H70 V90 H90 V10Z" fill="currentColor" />
      <rect x="38" y="38" width="24" height="24" fill="currentColor" />
    </svg>
  )
}

export default Logo
