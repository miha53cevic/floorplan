// The top bar, laid out as lens's viewer header: the name, then the rail's and the page's controls
// on the right, ending in the theme and the ⋯ menu.
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Ellipsis,
  Keyboard,
  Minus,
  MousePointerClick,
  PanelRight,
  Plus,
  Power,
  Trash2,
} from 'lucide-react';
import { Brand } from '../../ui/Brand.tsx';
import { Button } from '../../ui/Button.tsx';
import { IconButton } from '../../ui/IconButton.tsx';
import { Menu, MenuItem, MenuSection, MenuSeparator, MenuSwitch } from '../../ui/Menu.tsx';
import { ThemeMenu, type ThemeOption } from '../../ui/ThemeMenu.tsx';
import { TopBar, TopBarDivider } from '../../ui/TopBar.tsx';
import { isClosed } from '../../shared/status.ts';
import { THEMES } from '../../shared/theme.ts';
import type { PlanSummary } from '../../shared/types.ts';
import { UI_ZOOMS } from '../../shared/settings.ts';
import {
  askConfirm,
  copyPlanPath,
  openClear,
  openPlan,
  pickTheme,
  setCommenting,
  setLiveMocks,
  showKeys,
  stepChange,
  stepZoom,
  toggleRail,
} from '../actions.ts';
import { usePlanner } from '../store.ts';

const THEME_OPTIONS: ThemeOption[] = THEMES.map(({ name, bg, accent }) => ({ name, bg, accent }));
const done = (plan: PlanSummary): boolean => isClosed(plan.status);

/** The open plan's name; its menu goes to the repository's other plans. */
function PlanMenu() {
  const plans = usePlanner((state) => state.plans);
  const name = usePlanner((state) => state.name);
  const item = (plan: PlanSummary) => (
    <MenuItem
      key={plan.name}
      id={'plan-' + plan.name}
      icon={<Check size={14} className={plan.name === name ? 'text-accent' : 'invisible'} />}
      onSelect={() => openPlan(plan.name)}
    >
      <span className='flex items-center justify-between gap-3'>
        <span className='truncate'>{plan.name}</span>
        <span className='text-xs text-faint'>{plan.status}</span>
      </span>
    </MenuItem>
  );
  const active = plans.filter((plan) => !done(plan));
  const finished = plans.filter(done);
  return (
    <Menu
      id='plan-menu'
      label='Plans in this repository'
      align='start'
      triggerClass='inline-flex w-auto max-w-[40vw] gap-1 rounded-md px-2 text-md font-semibold text-text'
      className='w-[320px]'
      trigger={
        <>
          <span className='truncate'>{name ?? 'No plan'}</span>
          <ChevronDown size={13} className='flex-none text-muted' />
        </>
      }
    >
      {active.length > 0 && <MenuSection title='Plans'>{active.map(item)}</MenuSection>}
      {finished.length > 0 && <MenuSection title='Done'>{finished.map(item)}</MenuSection>}
    </Menu>
  );
}

/** lens's UI size: the whole page zoomed, the plan too, in the browser's steps. The menu stays open. */
function ZoomRow() {
  const zoom = usePlanner((state) => state.settings.uiZoom);
  return (
    <div data-part='ui-zoom' className='flex items-center gap-1 px-2 py-1'>
      <span className='flex-1'>UI size</span>
      <IconButton
        size='sm'
        label='Smaller'
        data-part='zoom-out'
        disabled={zoom === UI_ZOOMS[0]}
        onClick={() => stepZoom(-1)}
      >
        <Minus size={13} />
      </IconButton>
      <button
        type='button'
        data-part='zoom-reset'
        aria-label='Back to 100%'
        className='w-11 text-center text-sm tabular-nums text-muted hover:text-text'
        onClick={() => stepZoom(0)}
      >
        {zoom}%
      </button>
      <IconButton
        size='sm'
        label='Bigger'
        data-part='zoom-in'
        disabled={zoom === UI_ZOOMS[UI_ZOOMS.length - 1]}
        onClick={() => stepZoom(1)}
      >
        <Plus size={13} />
      </IconButton>
    </div>
  );
}

function MoreMenu() {
  const liveMocks = usePlanner((state) => state.settings.liveMocks);
  const ended = usePlanner((state) => state.view?.state.status === 'ended');
  const hasPlan = usePlanner((state) => state.view !== null);
  return (
    <Menu id='more-btn' label='More' trigger={<Ellipsis size={16} />} className='w-[240px]'>
      <MenuItem id='copy-path' icon={<Copy size={14} />} disabled={!hasPlan} onSelect={() => void copyPlanPath()}>
        Copy plan path
      </MenuItem>
      <MenuItem id='show-keys' icon={<Keyboard size={14} />} shortcut='?' onSelect={() => showKeys(true)}>
        Keyboard shortcuts
      </MenuItem>
      <MenuSeparator />
      <ZoomRow />
      <MenuSwitch
        id='live-mocks'
        checked={liveMocks}
        tip="Plans the agent writes next mount the project's real components in their mocks (from the next /floorplan)"
        onChange={setLiveMocks}
      >
        Live mocks
      </MenuSwitch>
      <MenuSeparator />
      <MenuItem id='clear-data' danger icon={<Trash2 size={14} />} onSelect={() => void openClear()}>
        Clear saved data…
      </MenuItem>
      <MenuItem
        id='end-plan'
        danger
        disabled={!hasPlan || ended}
        icon={<Power size={14} />}
        onSelect={() => askConfirm('end')}
      >
        {ended ? 'Plan ended' : 'End plan…'}
      </MenuItem>
    </Menu>
  );
}

/** What changed since the previous revision: how many, and arrows that step through them in the plan. */
function Changes() {
  const changes = usePlanner((state) => state.changes);
  if (!changes || changes.count === 0) return null;
  const { count, at } = changes;
  return (
    <span data-part='changes' className='flex flex-none items-center gap-1'>
      <Button size='sm' data-part='changes-count' onClick={() => stepChange(0)}>
        <span className='dot [--dot:var(--risk)]' />
        {at < 0 ? `${count} changed` : `${at + 1} of ${count} changed`}
      </Button>
      <IconButton label='Previous change' shortcut='⇧N' data-part='changes-prev' onClick={() => stepChange(-1)}>
        <ChevronUp size={16} />
      </IconButton>
      <IconButton label='Next change' shortcut='n' data-part='changes-next' onClick={() => stepChange(1)}>
        <ChevronDown size={16} />
      </IconButton>
    </span>
  );
}

export function Top() {
  const view = usePlanner((state) => state.view);
  const commenting = usePlanner((state) => state.commenting);
  const settings = usePlanner((state) => state.settings);
  const queued = view?.state.queue.length ?? 0;
  return (
    <TopBar>
      <Brand />
      <PlanMenu />
      {view && (
        <span data-part='revision' className='flex-none text-sm text-faint'>
          rev {view.state.revision}
        </span>
      )}
      <Changes />
      <span className='flex-1' />
      {/* a mode, so it says so in words; highlighted only while on, and not in the accent */}
      <Button
        size='sm'
        data-part='comment-toggle'
        // how to comment, taught where the mode is turned on
        shortcut='c'
        tip='Click any part of the plan, or select text, to comment on it'
        aria-pressed={commenting}
        className='aria-pressed:border-selected-ring aria-pressed:bg-selected-bg aria-pressed:text-text'
        onClick={() => setCommenting(!commenting)}
      >
        <MousePointerClick size={14} /> Comment
      </Button>
      {/* open is the rail's usual state: its button is never highlighted */}
      <IconButton
        label={settings.railOpen ? 'Hide the rail' : 'Show the rail'}
        data-part='rail-toggle'
        shortcut={'\\'}
        data-open={settings.railOpen || undefined}
        onClick={toggleRail}
      >
        <PanelRight size={16} />
        {/* a closed rail still says what's waiting in it, so nothing unsent is out of sight */}
        {!settings.railOpen && queued > 0 && (
          <span
            data-part='rail-badge'
            className='absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-2xs font-bold text-accent-fg'
          >
            {queued}
          </span>
        )}
      </IconButton>
      <TopBarDivider />
      <ThemeMenu theme={settings.theme} themes={THEME_OPTIONS} onPick={pickTheme} />
      <MoreMenu />
    </TopBar>
  );
}
