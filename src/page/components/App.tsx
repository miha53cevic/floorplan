import { railWidthAt, saveSettings } from '../actions.ts';
import { usePlanner } from '../store.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { KeysDialog } from './KeysDialog.tsx';
import { PlanFrame } from './PlanFrame.tsx';
import { Rail } from './Rail/index.tsx';
import { Resizer } from './Resizer.tsx';
import { Status } from './Status.tsx';
import { Top } from './Top.tsx';

export function App() {
  const railOpen = usePlanner((state) => state.settings.railOpen);
  const railWidth = usePlanner((state) => state.settings.railWidth);
  const hasPlan = usePlanner((state) => state.view !== null);
  return (
    <div className='flex h-dvh flex-col'>
      <Top />
      <div className='flex min-h-0 flex-1'>
        <main data-part='pane' className='grid min-w-0 flex-1 bg-surface'>
          <PlanFrame />
        </main>
        <Resizer
          id='rail-resizer'
          label='Resize the rail'
          panelId='rail'
          hidden={!railOpen || !hasPlan}
          widthAt={railWidthAt}
          onResized={(width) => void saveSettings({ railWidth: width })}
        />
        {railOpen && hasPlan && <Rail width={railWidth} />}
      </div>
      <Status />
      <ConfirmDialog />
      <KeysDialog />
    </div>
  );
}
