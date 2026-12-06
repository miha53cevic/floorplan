// The top bar, laid out as lens's viewer header: the name, then the rail's and the page's controls
// on the right, ending in the theme and the ⋯ menu.
import { Check, ChevronDown, ChevronUp, Copy, Ellipsis, MousePointerClick, PanelRight, Power } from 'lucide-react';
import { Brand } from '../../ui/Brand.tsx';
import { Button } from '../../ui/Button.tsx';
import { IconButton } from '../../ui/IconButton.tsx';
import { Menu, MenuItem, MenuSection, MenuSeparator } from '../../ui/Menu.tsx';
import { ThemeMenu, type ThemeOption } from '../../ui/ThemeMenu.tsx';
import { TopBar, TopBarDivider } from '../../ui/TopBar.tsx';
import { isClosed } from '../../shared/status.ts';
import { THEMES } from '../../shared/theme.ts';
import type { PlanSummary } from '../../shared/types.ts';
import { askConfirm, copyPlanPath, openPlan, saveSettings, setCommenting, stepChange, toggleRail } from '../actions.ts';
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

function MoreMenu() {
  const ended = usePlanner((state) => state.view?.state.status === 'ended');
  const hasPlan = usePlanner((state) => state.view !== null);
  return (
    <Menu id='more-btn' label='More' trigger={<Ellipsis size={16} />} className='w-[240px]'>
      <MenuItem id='copy-path' icon={<Copy size={14} />} disabled={!hasPlan} onSelect={() => void copyPlanPath()}>
        Copy plan path
      </MenuItem>
      <MenuSeparator />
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
      <IconButton label='Previous change' data-part='changes-prev' onClick={() => stepChange(-1)}>
        <ChevronUp size={16} />
      </IconButton>
      <IconButton label='Next change' data-part='changes-next' onClick={() => stepChange(1)}>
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
      <ThemeMenu theme={settings.theme} themes={THEME_OPTIONS} onPick={(theme) => void saveSettings({ theme })} />
      <MoreMenu />
    </TopBar>
  );
}
