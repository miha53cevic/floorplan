import { railWidthAt, saveSettings } from '../actions.ts';
import { usePlanner } from '../store.ts';
import { ClearDialog } from './ClearDialog.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { KeysDialog } from './KeysDialog.tsx';
import { PlanFrame } from './PlanFrame.tsx';
import { Rail } from './Rail/index.tsx';
import { RailSkeleton, TopSkeleton } from './PlannerSkeleton.tsx';
import { Resizer } from './Resizer.tsx';
import { Status } from './Status.tsx';
import { Top } from './Top.tsx';

export function App() {
  const railOpen = usePlanner((state) => state.settings.railOpen);
  const railWidth = usePlanner((state) => state.settings.railWidth);
  const hasPlan = usePlanner((state) => state.view !== null);
  // the first ask for the plans hasn't come back: the planner's shape, the name the URL gives, the rail as it was
  const loaded = usePlanner((state) => state.loaded);
  const rail = railOpen && (hasPlan || !loaded);
  return (
    <div className='flex h-dvh flex-col' aria-busy={!loaded || undefined}>
      {loaded ? <Top /> : <TopSkeleton name={new URLSearchParams(location.search).get('plan')} />}
      <div className='flex min-h-0 flex-1'>
        <main data-part='pane' className='grid min-w-0 flex-1 bg-surface'>
          <PlanFrame />
        </main>
        <Resizer
          id='rail-resizer'
          label='Resize the rail'
          panelId='rail'
          hidden={!rail}
          widthAt={railWidthAt}
          onResized={(width) => void saveSettings({ railWidth: width })}
        />
        {rail && (loaded ? <Rail width={railWidth} /> : <RailSkeleton width={railWidth} />)}
      </div>
      <Status />
      <ConfirmDialog />
      <KeysDialog />
      <ClearDialog />
    </div>
  );
}
