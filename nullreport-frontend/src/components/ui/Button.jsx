function Button({ children, icon, variant = 'primary', onClick, className = '', type = 'button', disabled = false }) {
  const variants = {
    primary: 'bg-lavender text-white hover:bg-lavender-dark disabled:opacity-50 disabled:cursor-not-allowed',
    secondary: 'bg-surface border border-border text-text hover:bg-hover disabled:opacity-50 disabled:cursor-not-allowed',
  }

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center gap-2 h-11 px-4 rounded-xl text-sm font-medium transition-colors ${variants[variant]} ${className}`}
    >
      {icon}
      {children}
    </button>
  )
}

export default Button
