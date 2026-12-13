// Across the top of the pane, when something is wrong with the server: the planner stopped, or a change
// wasn't saved, with Report it (ReportDialog). Nothing when all is well; the agent's state is the tab on the dock's card.
import { CircleAlert, Unplug } from 'lucide-react';
import { Button } from '../../ui/Button.tsx';
import { openReport } from '../actions.ts';
import { usePlanner } from '../store.ts';

export function Banner() {
  const error = usePlanner((state) => state.error);
  const gone = usePlanner((state) => state.gone);
  if (!gone && !error) return null;
  return (
    <div
      data-part='banner'
      data-kind={gone ? 'gone' : 'failed'}
      role='alert'
      className='absolute inset-x-0 top-0 z-(--z-sticky) flex items-center gap-2 border-b border-line bg-raised px-4 py-2 text-sm shadow-2'
    >
      {gone ? (
        <Unplug size={14} className='flex-none text-danger' />
      ) : (
        <CircleAlert size={14} className='flex-none text-danger' />
      )}
      <span className='font-semibold text-danger'>{gone ? 'The planner stopped' : 'Not saved'}</span>
      <span className='min-w-0 flex-1 truncate text-muted'>
        {gone ? 'Run floorplan open to start it again.' : error}
      </span>
      {!gone && (
        <Button size='xs' data-part='banner-report' onClick={openReport}>
          Report it
        </Button>
      )}
    </div>
  );
}
