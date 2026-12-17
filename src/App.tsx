import { useEffect, useState } from 'react';
import { LandingView } from './components/LandingView';
import { VoiceCompanionApp } from './components/VoiceCompanionApp';

function getInitialMode(): 'landing' | 'app' {
  if (typeof window === 'undefined') return 'landing';
  const params = new URLSearchParams(window.location.search);
  return params.get('mode') === 'app' ? 'app' : 'landing';
}

export function App() {
  const [viewMode, setViewMode] = useState<'landing' | 'app'>(getInitialMode);

  useEffect(() => {
    const onPopState = () => setViewMode(getInitialMode());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToMode = (mode: 'landing' | 'app') => {
    setViewMode(mode);
    const url = new URL(window.location.href);
    if (mode === 'app') {
      url.searchParams.set('mode', 'app');
    } else {
      url.searchParams.delete('mode');
      url.searchParams.delete('proactive');
    }
    window.history.pushState({}, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (viewMode === 'app') {
    return <VoiceCompanionApp onBackToLanding={() => navigateToMode('landing')} />;
  }

  return <LandingView onOpenApp={() => navigateToMode('app')} />;
}

export default App;
