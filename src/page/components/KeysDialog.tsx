// The ? dialog: the planner's keys (shared/keys.ts), as lens's ? help lists its own.
import { useEffect, useRef } from 'react';
import { Button } from '../../ui/Button.tsx';
import { Kbd } from '../../ui/Kbd.tsx';
import { KEY_HELP } from '../../shared/keys.ts';
import { showKeys } from '../actions.ts';
import { usePlanner } from '../store.ts';

export function KeysDialog() {
  const open = usePlanner((state) => state.keysOpen);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      data-part='keys'
      open={open && !ref.current?.showModal ? true : undefined}
      onClose={() => showKeys(false)}
      className='m-auto w-[min(440px,calc(100vw-32px))] rounded-lg border border-line bg-raised p-0 text-text shadow-lg backdrop:bg-black/40'
    >
      {open && (
        <form method='dialog' className='flex flex-col gap-3 p-5' onSubmit={(event) => event.preventDefault()}>
          <h2 className='m-0 text-lg'>Keyboard shortcuts</h2>
          <p className='m-0 text-sm text-muted'>While no text box has focus, in the plan too.</p>
          <div className='flex flex-col'>
            {KEY_HELP.map((row) => (
              <div
                key={row.action}
                data-part='key-row'
                className='flex items-center gap-3 border-b border-line py-2 last:border-b-0'
              >
                <span className='flex min-w-0 flex-1 flex-col'>
                  <span className='text-sm'>{row.action}</span>
                  {row.hint && <span className='text-xs text-faint'>{row.hint}</span>}
                </span>
                <span className='flex flex-none items-center gap-2 text-xs text-faint'>
                  {row.keys.map((combo, index) => (
                    <span key={combo} className='flex items-center gap-2'>
                      {index > 0 && 'or'}
                      <Kbd combo={combo} />
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </div>
          <div className='flex justify-end'>
            <Button data-part='keys-close' autoFocus onClick={() => showKeys(false)}>
              Close
            </Button>
          </div>
        </form>
      )}
    </dialog>
  );
}
