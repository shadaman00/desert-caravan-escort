import './index.css';
import { GameEngine } from './core/GameEngine';

// Load casual Korean web fonts dynamically in normal online browsers (avoids offline/sandbox DNS errors)
if (
  typeof document !== 'undefined' &&
  typeof navigator !== 'undefined' &&
  !navigator.webdriver &&
  navigator.onLine
) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href =
    'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@500;600;700&family=Jua&display=swap';
  document.head.appendChild(link);
}

const rootEl = document.getElementById('root');
if (rootEl) {
  const engine = new GameEngine(rootEl);
  void engine.boot();
}
