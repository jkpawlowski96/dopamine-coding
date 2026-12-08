import { useId } from 'react';
import type { AiProvider } from '@dr/shared';
import { useVibe } from './theme';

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

/** Ilustracja Corporate Mode: elegancki garnitur z krawatem, kubek kawy i zielony check HR-approved. */
export function CorporateArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 110" width="160" height="110" fill="none" aria-hidden className={className}>
      <defs>
        <linearGradient id="corp-bg" x1="0" y1="0" x2="160" y2="110" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1f6feb" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#3fb950" stopOpacity="0.14" />
        </linearGradient>
        <linearGradient id="corp-tie" x1="80" y1="36" x2="80" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#58a6ff" />
          <stop offset="100%" stopColor="#1f6feb" />
        </linearGradient>
      </defs>
      <rect x="6" y="6" width="148" height="98" rx="18" fill="url(#corp-bg)" />
      {/* marynarka i koszula */}
      <path d="M44 104c2-22 14-34 36-34s34 12 36 34H44Z" fill="#21262d" stroke="#4493f8" strokeOpacity="0.45" strokeWidth="1.5" />
      <path d="M64 70l16 26 16-26H64Z" fill="#e6edf3" />
      {/* krawat */}
      <path d="M76 70h8l-1.5 6 4 16-6.5 8-6.5-8 4-16L76 70Z" fill="url(#corp-tie)" />
      {/* głowa z okularami */}
      <circle cx="80" cy="44" r="19" fill="#30363d" stroke="#58a6ff" strokeOpacity="0.5" strokeWidth="1.5" />
      <rect x="65" y="38" width="12" height="8" rx="3" fill="#0d1117" stroke="#58a6ff" strokeWidth="1.8" />
      <rect x="83" y="38" width="12" height="8" rx="3" fill="#0d1117" stroke="#58a6ff" strokeWidth="1.8" />
      <path d="M77 42h6" stroke="#58a6ff" strokeWidth="1.8" />
      <path d="M74 52c3 2.5 9 2.5 12 0" stroke="#e6edf3" strokeWidth="2" strokeLinecap="round" />
      {/* kubek kawy po lewej */}
      <rect x="20" y="68" width="18" height="20" rx="4" fill="#30363d" stroke="#8b949e" strokeWidth="1.5" />
      <path d="M38 73h3a4 4 0 0 1 0 8h-3" stroke="#8b949e" strokeWidth="1.5" />
      <path d="M26 63c0-3 3-3 3-6M32 63c0-3 3-3 3-6" stroke="#8b949e" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
      {/* tarcza / check HR-approved po prawej */}
      <circle cx="130" cy="34" r="14" fill="#238636" />
      <path d="M123.5 34.5l4.2 4.2 8.8-9" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Ilustracja Sarcastic Mode: uśmiechnięta złośliwa maskotka w okularach z różkami, płomieniem i błyskawicą. */
export function SarcasticArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 110" width="160" height="110" fill="none" aria-hidden className={className}>
      <defs>
        <linearGradient id="sarc-bg" x1="0" y1="0" x2="160" y2="110" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fe2c55" stopOpacity="0.28" />
          <stop offset="50%" stopColor="#d62976" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#fa7e1e" stopOpacity="0.24" />
        </linearGradient>
        <linearGradient id="sarc-face" x1="50" y1="22" x2="110" y2="92" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fa7e1e" />
          <stop offset="55%" stopColor="#fe2c55" />
          <stop offset="100%" stopColor="#962fbf" />
        </linearGradient>
        <linearGradient id="sarc-bolt" x1="126" y1="16" x2="144" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#feda75" />
          <stop offset="100%" stopColor="#fa7e1e" />
        </linearGradient>
      </defs>
      <rect x="6" y="6" width="148" height="98" rx="18" fill="url(#sarc-bg)" />
      {/* różki */}
      <path d="M56 36c-8-10-10-19-4-23 5 3 11 8 15 16" fill="#fe2c55" />
      <path d="M104 36c8-10 10-19 4-23-5 3-11 8-15 16" fill="#fa7e1e" />
      {/* buźka z gradientem */}
      <circle cx="80" cy="59" r="32" fill="url(#sarc-face)" />
      {/* ciemne okulary przeciwsłoneczne z błyskiem */}
      <path d="M52 49h24c2 0 3 1.5 2.5 3.5l-2 8.5c-.8 3.2-3.5 5-7 5h-9c-4 0-7-2.8-7.5-7l-1-6.5c-.3-2 1-3.5 3-3.5Z" fill="#0d1117" />
      <path d="M84 49h24c2 0 3.3 1.5 3 3.5l-1 6.5c-.5 4.2-3.5 7-7.5 7h-9c-3.5 0-6.2-1.8-7-5l-2-8.5c-.5-2 .5-3.5 2.5-3.5Z" fill="#0d1117" />
      <path d="M76 53h8" stroke="#0d1117" strokeWidth="3.5" />
      <path d="M57 53l6 9M89 53l6 9" stroke="#25f4ee" strokeWidth="2.2" strokeLinecap="round" opacity="0.85" />
      {/* cwaniacki uśmieszek */}
      <path d="M66 74c7 6 20 5 28-4" stroke="#0d1117" strokeWidth="3.6" strokeLinecap="round" />
      <path d="M90 70l6-3" stroke="#0d1117" strokeWidth="2.8" strokeLinecap="round" />
      {/* błyskawica po prawej */}
      <path d="M134 16l-11 18h8l-4 17 14-21h-8l1-14Z" fill="url(#sarc-bolt)" />
      {/* ognik / iskra po lewej */}
      <path d="M26 76c-6-5-7-13-2-19 1 4 4 5 5 2 1-4 3-7 6-9 0 6 5 9 5 16 0 7-5 12-10 12-2 0-3-.7-4-2Z" fill="#fa7e1e" />
      <path d="M29 76c-2-2-2-6 1-9 1 3 4 4 4 7 0 2-1.5 4-3 4-1 0-1.6-.8-2-2Z" fill="#feda75" />
    </svg>
  );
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

/** Oficjalna ikona GitHub (Octocat). */
export function GitHubIcon({ size = 16, className }: P) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden className={className}>
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

/** Oficjalna ikona LinkedIn (niebieski kwadrat z monogramem `in`). */
export function LinkedInIcon({ size = 16, className }: P) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden className={className}>
      <rect width="24" height="24" rx="4" fill="#0A66C2" />
      <path
        d="M7.05 9.5H4.25V18.5H7.05V9.5ZM5.65 5.05C4.73 5.05 4 5.78 4 6.7C4 7.62 4.73 8.35 5.65 8.35C6.57 8.35 7.3 7.62 7.3 6.7C7.3 5.78 6.57 5.05 5.65 5.05ZM19.75 13.34C19.75 10.61 18.29 9.27 16.21 9.27C14.58 9.27 13.73 10.17 13.31 10.81V9.5H10.52C10.56 10.31 10.52 18.5 10.52 18.5H13.31V13.47C13.31 13.2 13.33 12.93 13.41 12.74C13.63 12.2 14.12 11.64 14.95 11.64C16.04 11.64 16.51 12.47 16.51 13.69V18.5H19.75V13.34Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

/** Logo aplikacji: autorski wektorowy cukierek `</>` w trybie Dopamine lub zielony terminal `0101 / >_` w trybie Hacker. */
export function Logo({ size = 36, className }: P) {
  const { isHacker } = useVibe();
  const uid = useId().replace(/:/g, '');

  if (isHacker) {
    return (
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        aria-hidden
        className={className ? `logo logo-hacker ${className}` : 'logo logo-hacker'}
      >
        <rect x="3" y="3" width="58" height="58" rx="14" fill="var(--panel)" stroke="var(--accent)" strokeWidth="3" />
        <text
          x="32"
          y="21"
          textAnchor="middle"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          fontSize="10.5"
          fontWeight="800"
          fill="var(--accent)"
          opacity="0.82"
        >
          010101
        </text>
        <path
          d="M16 32l11 9-11 9"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line x1="33" y1="50" x2="49" y2="50" stroke="var(--ok)" strokeWidth="4.5" strokeLinecap="round" />
      </svg>
    );
  }

  const bgId = `dopa-bg-${uid}`;
  const ringId = `dopa-ring-${uid}`;
  const wingId = `dopa-wing-${uid}`;
  const bodyId = `dopa-body-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden
      className={className ? `logo logo-dopamine ${className}` : 'logo logo-dopamine'}
    >
      <defs>
        <linearGradient id={bgId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#261130" />
          <stop offset="100%" stopColor="#120a1c" />
        </linearGradient>
        <linearGradient id={ringId} x1="4" y1="60" x2="60" y2="4" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#feda75" />
          <stop offset="35%" stopColor="#fa7e1e" />
          <stop offset="68%" stopColor="#ff4d88" />
          <stop offset="100%" stopColor="#7c4dff" />
        </linearGradient>
        <linearGradient id={wingId} x1="8" y1="20" x2="56" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ff6b8b" />
          <stop offset="100%" stopColor="#d62976" />
        </linearGradient>
        <linearGradient id={bodyId} x1="18" y1="18" x2="46" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ff8aa8" />
          <stop offset="48%" stopColor="#ff5483" />
          <stop offset="100%" stopColor="#d62976" />
        </linearGradient>
      </defs>

      <rect x="3" y="3" width="58" height="58" rx="14" fill={`url(#${bgId})`} stroke={`url(#${ringId})`} strokeWidth="3" />

      {/* Iskierki dopaminy w rogach */}
      <path d="M13 10.5l1.1 2.9 2.9 1.1-2.9 1.1-1.1 2.9-1.1-2.9-2.9-1.1 2.9-1.1Z" fill="#feda75" opacity="0.92" />
      <path d="M51.5 46l0.9 2.4 2.4 0.9-2.4 0.9-0.9 2.4-0.9-2.4-2.4-0.9 2.4-0.9Z" fill="#25f4ee" opacity="0.9" />

      {/* Cukierek nachylony dynamicznie z kodowym `</>` w środku */}
      <g transform="rotate(-16 32 32)">
        {/* Skrzydełka papierka */}
        <path d="M19 32L9.5 21.5C7.2 20.2 6 22.8 7 26.2L8.8 32L7 37.8C6 41.2 7.2 43.8 9.5 42.5Z" fill={`url(#${wingId})`} />
        <path d="M45 32L54.5 21.5C56.8 20.2 58 22.8 57 26.2L55.2 32L57 37.8C58 41.2 56.8 43.8 54.5 42.5Z" fill={`url(#${wingId})`} />
        {/* Fałdki przy skręceniu papierka */}
        <path d="M18.5 27.5c-2.6.5-3.2 2.4-1.6 4.5-1.6 2.1-1 4 1.6 4.5" fill="#b32458" opacity="0.6" />
        <path d="M45.5 27.5c2.6.5 3.2 2.4 1.6 4.5 1.6 2.1 1 4-1.6 4.5" fill="#b32458" opacity="0.6" />
        {/* Środek cukierka */}
        <ellipse cx="32" cy="32" rx="14.8" ry="13.4" fill={`url(#${bodyId})`} />
        {/* Połysk na górze */}
        <path d="M22.5 25.4A11.2 9.2 0 0 1 33.8 21.3" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity="0.58" />
        {/* Kodowe `</>` na cukierku */}
        <path
          d="M26.8 28.4L22.8 32l4 3.6M37.2 28.4L41.2 32l-4 3.6M33.4 27.4l-2.8 9.2"
          fill="none"
          stroke="#fff"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}
