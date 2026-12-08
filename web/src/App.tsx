import { useEffect, useState } from 'react';
import { AutomationsProvider } from './AutomationsBoard';
import { ConfirmHost } from './confirm';
import { DopamineButton } from './DopamineButton';
import { Home } from './Home';
import { LangProvider } from './i18n';
import { SessionView } from './SessionView';
import { VibeProvider } from './theme';
import { VersionBar } from './VersionBar';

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
  return (
    <VibeProvider>
      <LangProvider>
        <AutomationsProvider>
          {id ? <SessionView id={id} onHome={() => setId(null)} /> : <Home onOpen={setId} />}
          <DopamineButton />
          <VersionBar />
          <ConfirmHost />
        </AutomationsProvider>
      </LangProvider>
    </VibeProvider>
  );
}
