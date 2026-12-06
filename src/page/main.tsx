// The planner page's entry point, bundled by the server when it starts (server.ts bundlePage).
import { createRoot } from 'react-dom/client';
// Tailwind's entry names the layers, so it comes first; then lens's tokens and base styles
import '../ui/styles/tailwind.css';
import '../ui/styles/tokens.css';
import '../ui/styles/base.css';
import { ErrorBoundary } from '../ui/ErrorBoundary.tsx';
import { motionReady } from '../ui/motion.ts';
import { installTooltips } from '../ui/tooltip.tsx';
import { DEFAULT_SETTINGS, parseSettings } from '../shared/settings.ts';
import { applyTheme } from '../shared/theme.ts';
import type { FromSdk } from '../shared/types.ts';
import { checkStamp, currentTheme, onFrameMessage, onVisible, toSdk } from './actions.ts';
import { App } from './components/App.tsx';
import { getState, initialState, update, usePlanner } from './store.ts';

function readData(): { settings?: unknown } {
  try {
    return JSON.parse(document.getElementById('planner-data')?.textContent || '{}') as { settings?: unknown };
  } catch {
    return {};
  }
}

update(initialState({ ...DEFAULT_SETTINGS, ...parseSettings(readData().settings) }));

// the theme is the document's, and the plan's: painted now, and again when the pick changes
const paint = () => {
  const theme = currentTheme();
  applyTheme(document.documentElement, theme);
  toSdk({ type: 'theme', theme });
};
paint();

// one tab is one plan: the tab says which, and ● while the agent said something not seen yet
const title = () => {
  const { view, tabUnseen } = getState();
  document.title = view ? `${tabUnseen ? '● ' : ''}${view.name} · lens.plan` : 'lens.plan';
};
title();

usePlanner.subscribe((state, previous) => {
  if (state.settings.theme !== previous.settings.theme) paint();
  if (state.view?.name !== previous.view?.name || state.tabUnseen !== previous.tabUnseen) title();
});

window.addEventListener('message', (event) => void onFrameMessage(event as MessageEvent<FromSdk>));
document.addEventListener('visibilitychange', () => {
  onVisible();
  void checkStamp();
});
window.addEventListener('focus', onVisible);
void checkStamp();
setInterval(() => void checkStamp(), 1000);

const root = document.getElementById('root')!;
createRoot(root).render(
  <ErrorBoundary what='The planner'>
    <App />
  </ErrorBoundary>,
);
installTooltips();
motionReady();
