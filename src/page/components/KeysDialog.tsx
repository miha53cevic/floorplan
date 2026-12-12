// The ? dialog: the planner's keys (shared/keys.ts), as lens's ? help lists its own. Its title and Close stay put;
// only the list scrolls (ui/Modal.tsx).
import { Button } from '../../ui/Button.tsx';
import { Kbd } from '../../ui/Kbd.tsx';
import { Modal } from '../../ui/Modal.tsx';
import { KEY_HELP } from '../../shared/keys.ts';
import { showKeys } from '../actions.ts';
import { usePlanner } from '../store.ts';

export function KeysDialog() {
  const open = usePlanner((state) => state.keysOpen);
  return (
    <Modal
      open={open}
      onClose={() => showKeys(false)}
      part='keys'
      title='Keyboard shortcuts'
      description='While no text box has focus, in the plan too.'
      footer={
        <Button data-part='keys-close' onClick={() => showKeys(false)}>
          Close
        </Button>
      }
    >
      <div data-part='keys-list' className='flex flex-col'>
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
    </Modal>
  );
}
