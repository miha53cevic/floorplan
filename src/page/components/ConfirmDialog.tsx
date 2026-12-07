import { useEffect, useRef } from 'react';
import { Button } from '../../ui/Button.tsx';
import { answerLabel } from '../../shared/answers.ts';
import { buildCarries } from '../../shared/text.ts';
import { askConfirm, send } from '../actions.ts';
import { useAgent } from '../hooks/useAgent.ts';
import { usePlanner } from '../store.ts';

/** The confirm before Build it and End plan: a native <dialog>, so Escape and focus work as usual. */
export function ConfirmDialog() {
  const confirm = usePlanner((state) => state.confirm);
  const view = usePlanner((state) => state.view);
  const decisions = usePlanner((state) => state.decisions);
  const answers = usePlanner((state) => state.answers);
  const defaults = usePlanner((state) => state.defaults);
  const message = usePlanner((state) => state.message);
  const busy = usePlanner((state) => state.busy);
  const ref = useRef<HTMLDialogElement>(null);
  const { agent } = useAgent();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (confirm && !dialog.open) dialog.showModal?.();
    if (!confirm && dialog.open) dialog.close();
  }, [confirm]);

  const queued = view?.state.queue.length ?? 0;
  const open = decisions.filter((decision) => !answerLabel(decision, answers[decision.id]));
  const answered = decisions.length - open.length;
  const build = confirm === 'build';

  return (
    <dialog
      ref={ref}
      data-part='confirm'
      data-kind={confirm ?? undefined}
      open={confirm !== null && !ref.current?.showModal ? true : undefined}
      onClose={() => askConfirm(null)}
      className='m-auto w-[min(440px,calc(100vw-32px))] rounded-lg border border-line bg-raised p-0 text-text shadow-lg backdrop:bg-black/40'
    >
      {confirm && (
        <form method='dialog' className='flex flex-col gap-3 p-5' onSubmit={(event) => event.preventDefault()}>
          <h2 className='m-0 text-lg'>{build ? 'Build this plan?' : 'End this plan?'}</h2>
          {build ? (
            <>
              <p className='m-0 text-sm text-muted'>
                The agent starts changing code, and the plan closes: no more feedback on it.{' '}
                {buildCarries(answered, decisions.length, queued, Boolean(message.trim()))}
                {agent === 'working' && (
                  <span data-part='confirm-busy'>
                    {' '}
                    The agent is still on your last message: it builds after that reply.
                  </span>
                )}
              </p>
              {open.length > 0 && (
                <div data-part='confirm-open' className='flex flex-col gap-1 rounded-md border border-line p-3'>
                  <span className='text-xs font-semibold'>Not answered: the agent builds the recommendation</span>
                  <ul className='m-0 pl-4 text-sm text-muted'>
                    {open.map((decision) => {
                      const recommended = answerLabel(decision, defaults[decision.id]);
                      return (
                        <li key={decision.id}>
                          {decision.title}
                          {recommended ? ` → ${recommended}` : ' (no recommendation)'}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <p className='m-0 text-sm text-muted'>
              The agent stops listening. Anything still queued goes with it. You can't send to this plan after.
            </p>
          )}
          <div className='flex justify-end gap-2'>
            <Button data-part='confirm-cancel' onClick={() => askConfirm(null)}>
              Cancel
            </Button>
            <Button
              data-part='confirm-ok'
              variant={build ? 'primary' : 'danger'}
              disabled={busy}
              autoFocus={!build}
              onClick={() => void send(build ? 'build' : 'end')}
            >
              {build ? 'Build it' : 'End plan'}
            </Button>
          </div>
        </form>
      )}
    </dialog>
  );
}
