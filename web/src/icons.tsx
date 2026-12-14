import { useId } from 'react';
import type { AiProvider } from '@dr/shared';
import githubLogoUrl from './assets/github-logo.png';
import jiraLogoUrl from './assets/jira-logo.png';
import { useVibe } from './theme';

// Ikony w stylu Octicons (GitHub), loga dostawców AI + logo serwisu.
type P = { size?: number; className?: string };

/** Oficjalne logo Jira (pobrane lokalnie, używane jako ikona/emoji zakładki Jira). */
export function JiraIcon({ size = 16, className }: P) {
  return (
    <img
      src={jiraLogoUrl}
      width={size}
      height={size}
      alt=""
      aria-hidden
      className={className ? `jira-brand-icon ${className}` : 'jira-brand-icon'}
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(3, Math.round(size * 0.22)),
        objectFit: 'cover',
        verticalAlign: '-0.18em',
        display: 'inline-block',
        flexShrink: 0,
      }}
    />
  );
}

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

/** Oficjalna ikona GitHub (pobrane logo Octocat). */
export function GitHubIcon({ size = 16, className }: P) {
  return (
    <img
      src={githubLogoUrl}
      width={size}
      height={size}
      alt=""
      aria-hidden
      className={className ? `github-brand-icon ${className}` : 'github-brand-icon'}
      style={{
        width: size,
        height: size,
        objectFit: 'contain',
        verticalAlign: '-0.18em',
        display: 'inline-block',
        flexShrink: 0,
      }}
    />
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

/**
 * Proceduralne logo Dopamine Coding (SVG generowane w JS):
 * cząsteczka dopaminy, której pierścień tworzą nawiasy `{` `}` i slashe `/`,
 * w środku prompt `>_`, po lewej wiązania katecholowe, a po prawej iskra dopaminy
 * z proceduralnie wyliczanymi promieniami. Dostosowuje paletę do Dopamine / 01 Hacker.
 */
export function Logo({
  size = 36,
  className,
  animated = false,
}: P & { animated?: boolean }) {
  const { isHacker, isZen, hackerAccent } = useVibe();
  const uid = useId().replace(/:/g, '');

  const mainGradId = `dopa-mol-${uid}`;
  const tailGradId = `dopa-tail-${uid}`;
  const sparkGradId = `dopa-spark-${uid}`;
  const glowId = `dopa-glow-${uid}`;

  // Proceduralnie generowane promienie iskry dopaminy wokół punktu (138, 22)
  const sparkCx = 138;
  const sparkCy = 22;
  const sparkRays = Array.from({ length: 12 }, (_, idx) => {
    const angle = (idx * Math.PI * 2) / 12;
    const innerR = 7.4;
    const outerR = idx % 2 === 0 ? 13.8 : 10.6;
    return {
      x1: Number((sparkCx + Math.cos(angle) * innerR).toFixed(2)),
      y1: Number((sparkCy + Math.sin(angle) * innerR).toFixed(2)),
      x2: Number((sparkCx + Math.cos(angle) * outerR).toFixed(2)),
      y2: Number((sparkCy + Math.sin(angle) * outerR).toFixed(2)),
      major: idx % 2 === 0,
    };
  });

  const width = Math.round(size * 1.72);
  const height = size;

  const stopsMain = isHacker
    ? hackerAccent === 'red'
      ? [
          ['0%', '#b91c1c'],
          ['42%', '#ef4444'],
          ['76%', '#ff3b52'],
          ['100%', '#fb7185'],
        ]
      : hackerAccent === 'blue'
        ? [
            ['0%', '#0284c7'],
            ['42%', '#0ea5e9'],
            ['76%', '#38bdf8'],
            ['100%', '#00e5ff'],
          ]
        : [
            ['0%', '#00b84c'],
            ['42%', '#00e65c'],
            ['76%', '#39ff14'],
            ['100%', '#00ffaa'],
          ]
    : isZen
      ? [
          ['0%', '#388bfd'],
          ['48%', '#2f81f7'],
          ['100%', '#58a6ff'],
        ]
      : [
          ['0%', '#a855f7'],
          ['34%', '#ff2e88'],
          ['64%', '#7c5cff'],
          ['100%', '#22d3ee'],
        ];

  const stopsTail = isHacker
    ? hackerAccent === 'red'
      ? [
          ['0%', '#ef4444'],
          ['100%', '#ff3b52'],
        ]
      : hackerAccent === 'blue'
        ? [
            ['0%', '#38bdf8'],
            ['100%', '#00e5ff'],
          ]
        : [
            ['0%', '#00e65c'],
            ['100%', '#39ff14'],
          ]
    : isZen
      ? [
          ['0%', '#58a6ff'],
          ['100%', '#3fb950'],
        ]
      : [
          ['0%', '#22d3ee'],
          ['60%', '#10e8a5'],
          ['100%', '#4ade80'],
        ];

  const sparkCore = isHacker
    ? hackerAccent === 'red'
      ? '#ffe4e6'
      : hackerAccent === 'blue'
        ? '#e0f2fe'
        : '#b9ffd0'
    : isZen
      ? '#7ee787'
      : '#d9ffe8';
  const sparkColor = isHacker
    ? hackerAccent === 'red'
      ? '#ff3b52'
      : hackerAccent === 'blue'
        ? '#00e5ff'
        : '#39ff14'
    : isZen
      ? '#3fb950'
      : '#34f58c';
  const nodeFill = isHacker
    ? hackerAccent === 'red'
      ? '#ff3b52'
      : hackerAccent === 'blue'
        ? '#38bdf8'
        : '#39ff14'
    : isZen
      ? '#58a6ff'
      : '#38f2ff';
  const nodeStrokeA = isHacker
    ? hackerAccent === 'red'
      ? '#dc2626'
      : hackerAccent === 'blue'
        ? '#0284c7'
        : '#00cc55'
    : isZen
      ? '#2f81f7'
      : '#ff3d8b';
  const nodeStrokeB = isHacker
    ? hackerAccent === 'red'
      ? '#ff5c72'
      : hackerAccent === 'blue'
        ? '#00e5ff'
        : '#00ff66'
    : isZen
      ? '#388bfd'
      : '#a855f7';

  return (
    <svg
      viewBox="0 0 160 88"
      width={width}
      height={height}
      aria-hidden
      className={[
        'logo',
        isHacker ? 'logo-hacker' : isZen ? 'logo-zen' : 'logo-dopamine',
        animated && !isZen ? 'logo-animated' : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <defs>
        <linearGradient id={mainGradId} x1="16" y1="22" x2="104" y2="66" gradientUnits="userSpaceOnUse">
          {stopsMain.map(([off, col]) => (
            <stop key={off} offset={off} stopColor={col} />
          ))}
        </linearGradient>
        <linearGradient id={tailGradId} x1="94" y1="32" x2="140" y2="20" gradientUnits="userSpaceOnUse">
          {stopsTail.map(([off, col]) => (
            <stop key={off} offset={off} stopColor={col} />
          ))}
        </linearGradient>
        <radialGradient id={sparkGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={sparkCore} stopOpacity="1" />
          <stop offset="42%" stopColor={sparkColor} stopOpacity="0.92" />
          <stop offset="100%" stopColor={sparkColor} stopOpacity="0" />
        </radialGradient>
        <filter id={glowId} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="2.0" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <g filter={isZen ? undefined : `url(#${glowId})`}>
        {/* Lewe rozgałęzienia katecholowe (cząsteczka dopaminy) */}
        <path
          d="M52 31 L38 22 L24 31"
          fill="none"
          stroke={`url(#${mainGradId})`}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M52 57 L38 66 L24 57"
          fill="none"
          stroke={`url(#${mainGradId})`}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Węzły po lewej stronie */}
        <circle cx="38" cy="22" r="4.3" fill={nodeFill} stroke={nodeStrokeA} strokeWidth="2.1" />
        <circle cx="24" cy="31" r="4.5" fill={nodeFill} stroke={nodeStrokeB} strokeWidth="2.1" />
        <circle cx="38" cy="66" r="4.3" fill={nodeFill} stroke={nodeStrokeB} strokeWidth="2.1" />
        <circle cx="24" cy="57" r="4.5" fill="var(--bg, #0d1117)" stroke={nodeStrokeB} strokeWidth="2.2" />

        {/* Centralny heksagon zbudowany z nawiasów `{` i `}` */}
        <path
          d="M66 21 L54 28.5 L54 39.2 L48.5 44 L54 48.8 L54 59.5 L66 67"
          fill="none"
          stroke={`url(#${mainGradId})`}
          strokeWidth="4.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M82 21 L94 28.5 L94 39.2 L99.5 44 L94 48.8 L94 59.5 L82 67"
          fill="none"
          stroke={`url(#${mainGradId})`}
          strokeWidth="4.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Górny i dolny slash `/` domykające pierścień */}
        <line
          x1="78.5"
          y1="11.5"
          x2="70.5"
          y2="29"
          stroke={`url(#${mainGradId})`}
          strokeWidth="4.3"
          strokeLinecap="round"
        />
        <line
          x1="77.5"
          y1="59"
          x2="69.5"
          y2="76.5"
          stroke={`url(#${mainGradId})`}
          strokeWidth="4.3"
          strokeLinecap="round"
        />

        {/* Prompt `>_` wewnątrz pierścienia */}
        <path
          d="M64 36.8 L73.2 44 L64 51.2"
          fill="none"
          stroke={`url(#${mainGradId})`}
          strokeWidth="3.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="76.5"
          y1="51.2"
          x2="86.5"
          y2="51.2"
          stroke={`url(#${tailGradId})`}
          strokeWidth="3.9"
          strokeLinecap="round"
          className="logo-cursor"
        />

        {/* Prawy łańcuch etyloaminowy biegnący do iskry */}
        <path
          d="M94 31 L108.5 22 L122.5 31.5 L138 22"
          fill="none"
          stroke={`url(#${tailGradId})`}
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Proceduralny rozbłysk iskry dopaminy */}
        <g className="logo-spark">
          <circle cx={sparkCx} cy={sparkCy} r="13.5" fill={`url(#${sparkGradId})`} opacity="0.65" />
          {sparkRays.map((ray, i) => (
            <line
              key={i}
              x1={ray.x1}
              y1={ray.y1}
              x2={ray.x2}
              y2={ray.y2}
              stroke={sparkColor}
              strokeWidth={ray.major ? '2.1' : '1.4'}
              strokeLinecap="round"
              opacity={ray.major ? 0.95 : 0.72}
            />
          ))}
          <circle cx={sparkCx} cy={sparkCy} r="4.6" fill={sparkCore} />
        </g>

        {/* Subtelny płynący impuls energii po cząsteczce (wyłączony w trybie Zen) */}
        {animated && !isZen && (
          <path
            d="M24 31 L38 22 L52 31 L54 39.2 L48.5 44 L54 48.8 L54 59.5 L66 67 M94 31 L108.5 22 L122.5 31.5 L138 22"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="logo-energy-pulse"
          />
        )}
      </g>
    </svg>
  );
}
