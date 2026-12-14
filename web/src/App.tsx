import { useEffect, useState } from 'react';
import { AutomationsProvider } from './AutomationsBoard';
import { ConfirmHost } from './confirm';
import { DopamineButton } from './DopamineButton';
import { Home } from './Home';
import { LangProvider } from './i18n';
import { SessionView } from './SessionView';
import { useTelemetryOnLoad } from './telemetry';
import { VibeProvider } from './theme';
import { VersionBar } from './VersionBar';
import { VoiceActivityBar } from './VoiceActivityBar';

function useHashId(): [string | null, (id: string | null) => void] {
  const read = () => location.hash.match(/^#\/s\/(.+)$/)?.[1] ?? null;
  const [id, setId] = useState(read);
  useEffect(() => {
    const on = () => setId(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return [id, (v) => (location.hash = v ? `#/s/${v}` : '')];
}

export function App() {
  const [id, setId] = useHashId();
  useTelemetryOnLoad();
  return (
    <VibeProvider>
      <LangProvider>
        <AutomationsProvider>
          {id ? <SessionView id={id} onHome={() => setId(null)} /> : <Home onOpen={setId} />}
          <footer className="app-bottom-bar" role="contentinfo">
            <div className="app-bottom-left">
              <DopamineButton />
            </div>
            <div className="app-bottom-center">
              <VoiceActivityBar />
            </div>
            <div className="app-bottom-right">
              <VersionBar />
            </div>
          </footer>
          <ConfirmHost />
        </AutomationsProvider>
      </LangProvider>
    </VibeProvider>
  );
}
