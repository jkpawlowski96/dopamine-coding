import type { AiProvider } from '@dr/shared';

// Ikony w stylu Octicons (GitHub), loga dostawców AI + logo serwisu.
type P = { size?: number; className?: string };

/** Logo Claude (charakterystyczna gwiazda/iskra Anthropic w kolorze #D97757). */
export function ClaudeIcon({ size = 15, className }: P) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden className={className}>
      <path
        d="M17.304 3.541l-3.672 6.893 6.242-3.255.894 1.714-6.498 2.86 6.842 1.38-.38 1.894-6.716-1.809 4.53 5.276-1.464 1.258-4.294-5.485.814 6.935-1.918.225-.454-6.968-3.448 6.08-1.682-.954 3.748-5.896-6.283 3.175-.87-1.726 6.535-2.772-6.824-1.465.405-1.889 6.693 1.896-4.46-5.335 1.48-1.238 4.222 5.54-.723-6.945 1.92-.2.362 6.973 3.527-6.034 1.67.975Z"
        fill="#D97757"
      />
    </svg>
  );
}

/** Logo Google Antigravity — kolorowy, lewitujący łuk „A” w palecie Google. */
export function AntigravityIcon({ size = 15, className }: P) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden className={className}>
      <defs>
        <linearGradient id="ag-grad" x1="2" y1="20" x2="22" y2="4" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4285F4" />
          <stop offset="35%" stopColor="#34A853" />
          <stop offset="70%" stopColor="#FBBC05" />
          <stop offset="100%" stopColor="#EA4335" />
        </linearGradient>
      </defs>
      <path
        d="M4.2 19.6C6.4 13.1 9.1 4.2 12 4.2c2.9 0 5.6 8.9 7.8 15.4.35 1.02-.72 1.9-1.66 1.37-2.2-1.24-4.1-2.55-6.14-2.55s-3.94 1.31-6.14 2.55c-.94.53-2.01-.35-1.66-1.37Z"
        fill="url(#ag-grad)"
      />
      <circle cx="12" cy="11.8" r="2.2" fill="var(--bg)" />
    </svg>
  );
}

export function ProviderIcon({ provider, size = 15, className }: { provider: AiProvider; size?: number; className?: string }) {
  return provider === 'agy' ? <AntigravityIcon size={size} className={className} /> : <ClaudeIcon size={size} className={className} />;
}

export function PrIcon({ size = 16, className }: P) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} fill="currentColor" aria-hidden className={className}>
      <path d="M1.5 3.25a2.25 2.25 0 1 1 3 2.122v5.256a2.251 2.251 0 1 1-1.5 0V5.372A2.25 2.25 0 0 1 1.5 3.25Zm5.677-.177L9.573.677A.25.25 0 0 1 10 .854V2.5h1A2.5 2.5 0 0 1 13.5 5v5.628a2.251 2.251 0 1 1-1.5 0V5a1 1 0 0 0-1-1h-1v1.646a.25.25 0 0 1-.427.177L7.177 3.427a.25.25 0 0 1 0-.354ZM3.75 2.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm0 9.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm8.25.75a.75.75 0 1 0 1.5 0 .75.75 0 0 0-1.5 0Z" />
    </svg>
  );
}

export function ArrowRight({ size = 16, className }: P) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} fill="currentColor" aria-hidden className={className}>
      <path d="M8.22 2.97a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042l2.97-2.97H3.75a.75.75 0 0 1 0-1.5h7.44L8.22 4.03a.75.75 0 0 1 0-1.06Z" />
    </svg>
  );
}

export function CheckIcon({ size = 16, className }: P) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} fill="currentColor" aria-hidden className={className}>
      <path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z" />
    </svg>
  );
}

/** Logo: stos „rolek" z przyciskiem play wewnątrz nawiasów kodu, w gradiencie Instagrama. */
export function Logo({ size = 36 }: P) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden className="logo">
      <defs>
        <linearGradient id="dr-grad" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#feda75" />
          <stop offset="0.3" stopColor="#fa7e1e" />
          <stop offset="0.55" stopColor="#d62976" />
          <stop offset="0.8" stopColor="#962fbf" />
          <stop offset="1" stopColor="#4f5bd5" />
        </linearGradient>
      </defs>
      <rect x="13" y="3" width="24" height="34" rx="6" fill="url(#dr-grad)" opacity="0.35" transform="rotate(8 25 20)" />
      <rect x="11" y="7" width="26" height="36" rx="7" fill="url(#dr-grad)" />
      <path d="M21 18.5v11l9-5.5z" fill="#fff" />
      <path d="M16.5 17l-3.5 7.5 3.5 7.5M31.5 17l3.5 7.5-3.5 7.5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
    </svg>
  );
}
