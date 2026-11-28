import { cn } from '../lib/utils'

interface LogoProps {
  size?: number
  className?: string
  glow?: boolean
}

/** Original REHANVIP mark: a crown intersecting an orbital ring. */
export function Logo({ size = 40, className, glow = true }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={cn(glow && 'drop-shadow-[0_0_10px_rgba(47,92,255,0.65)]', className)}
      aria-label="REHANVIP AI logo"
      role="img"
    >
      <defs>
        <linearGradient id="rv-royal" x1="6" y1="6" x2="54" y2="58" gradientUnits="userSpaceOnUse">
          <stop stopColor="#5b86ff" />
          <stop offset="1" stopColor="#2f5cff" />
        </linearGradient>
        <linearGradient id="rv-gold" x1="10" y1="12" x2="52" y2="46" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f5d27a" />
          <stop offset="1" stopColor="#d4af37" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="29" fill="#070b18" stroke="url(#rv-royal)" strokeOpacity="0.6" />
      <ellipse
        cx="32"
        cy="37"
        rx="25"
        ry="9.5"
        transform="rotate(-18 32 37)"
        stroke="url(#rv-royal)"
        strokeWidth="2"
        opacity="0.95"
      />
      <ellipse
        cx="32"
        cy="37"
        rx="17"
        ry="6"
        transform="rotate(24 32 37)"
        stroke="url(#rv-gold)"
        strokeWidth="1.2"
        opacity="0.7"
      />
      <path d="M13 42.5 17.5 20 26.5 30 32 13 37.5 30 46.5 20 51 42.5Z" fill="url(#rv-gold)" />
      <path d="M13 43h38" stroke="#f5d27a" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="32" cy="9" r="2.4" fill="#f5d27a" />
    </svg>
  )
}

export function BrandName({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <Logo size={compact ? 34 : 42} />
      <div className="leading-tight">
        <div className="text-lg font-semibold tracking-tight text-white">
          REHAN<span className="bg-gradient-to-r from-gold-light to-gold bg-clip-text text-transparent">VIP</span>
          <span className="ml-1 text-sm font-normal text-slate-400">AI</span>
        </div>
        {!compact && <div className="text-[10px] uppercase tracking-[0.2em] text-slate-500">Personal intelligence</div>}
      </div>
    </div>
  )
}
