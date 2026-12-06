import { Power } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../ui/Button.tsx';
import { CopyCommand } from '../../ui/CopyCommand.tsx';
import { usePlanner } from '../store.ts';

/** After End plan, as lens's Ended page: what happened, what was kept, how to come back. */
function Ended({ name, file, onShow }: { name: string; file: string; onShow: () => void }) {
  return (
    <div
      data-part='ended'
      className='grid max-w-[460px] content-center justify-items-center gap-3 place-self-center p-6 text-center'
    >
      <Power size={22} className='text-muted' />
      <h2 className='m-0 text-xl'>This plan is ended</h2>
      <span className='text-muted'>
        The agent stopped listening. The plan and its conversation stay in <code>{file}</code>.
      </span>
      <span className='text-sm text-muted'>To pick it up again:</span>
      <CopyCommand command={`lens-plan open ${name}`} />
      <Button variant='ghost' size='sm' data-part='show-ended' onClick={onShow}>
        Show the plan
      </Button>
    </div>
  );
}

/** The open plan in a sandboxed frame; a new revision is a new frame (its `key`), so it reloads. */
export function PlanFrame() {
  const view = usePlanner((state) => state.view);
  const [shown, setShown] = useState<string | null>(null);
  if (!view) {
    return (
      <div
        data-part='empty'
        className='grid max-w-[420px] content-center justify-items-center gap-3 place-self-center p-6 text-center'
      >
        <h2 className='m-0 text-xl'>No plans yet</h2>
        <span className='text-muted'>
          Ask your agent for one. It writes the plan here and listens for what you say.
        </span>
        <CopyCommand command='/lens-plan <what to plan>' />
      </div>
    );
  }
  if (view.state.status === 'ended' && shown !== view.name) {
    return <Ended name={view.name} file={view.file} onShow={() => setShown(view.name)} />;
  }
  const src = `/plan/${encodeURIComponent(view.name)}.html?rev=${view.state.revision}`;
  return (
    <iframe
      key={`${view.name}@${src}`}
      data-part='frame'
      title={view.name}
      src={src}
      // scripts run and the plan's own popups open; no same origin, so it can't reach the page or the API.
      // While the rail's edge is dragged the frame lets the pointer through, or it would swallow the drag.
      sandbox='allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox'
      className='size-full border-0 bg-bg [body:has([data-dragging])_&]:pointer-events-none'
    />
  );
}
