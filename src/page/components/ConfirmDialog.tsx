import { Button } from '../../ui/Button.tsx';
import { CornerDownRight } from 'lucide-react';
import { answerLabel, openRequired } from '../../shared/answers.ts';
import { buildCarries } from '../../shared/text.ts';
import { answerDecision, askConfirm, openPlan, send } from '../actions.ts';
import { cancelVoice } from '../voice/actions.ts';
import { getState } from '../store.ts';
import { onIt } from '../../shared/agent.ts';
import { useAgent } from '../hooks/useAgent.ts';
import { usePlanner } from '../store.ts';
import { Modal } from '../../ui/Modal.tsx';

/** The confirm before Build it and End plan, and before a switch that would throw a take away (ui/Modal.tsx) */
export function ConfirmDialog() {
  const confirm = usePlanner((state) => state.confirm);
  const view = usePlanner((state) => state.view);
  const decisions = usePlanner((state) => state.decisions);
  const answers = usePlanner((state) => state.answers);
  const defaults = usePlanner((state) => state.defaults);
  const message = usePlanner((state) => state.message);
  const busy = usePlanner((state) => state.busy);
  const { agent, working } = useAgent();

  const queued = view?.state.queue.length ?? 0;
  // a required one holds the build (the server refuses it too); the rest go on the recommendation
  const required = openRequired(decisions, answers);
  const open = decisions.filter((decision) => !decision.required && !answerLabel(decision, answers[decision.id]));
  const answered = decisions.length - open.length;
  const build = confirm === 'build';
  const close = () => askConfirm(null);

  // one <dialog> for every kind, so the kind can change while it's open and it plays its exit as it closes
  const voice = confirm === 'voice' ? voiceConfirm() : null;
  return (
    <Modal
      open={confirm !== null}
      onClose={close}
      part='confirm'
      data={{ 'data-kind': confirm ?? undefined }}
      title={voice?.title ?? (build ? 'Build this plan?' : 'End this plan?')}
      footer={
        voice?.footer ?? (
          <>
            {build && required.length > 0 && (
              <span className='min-w-0 flex-1 text-sm text-muted'>
                {required.length === 1 ? '1 required decision left' : `${required.length} required decisions left`}
              </span>
            )}
            <Button data-part='confirm-cancel' onClick={close}>
              Cancel
            </Button>
            <Button
              data-part='confirm-ok'
              variant={build ? 'primary' : 'danger'}
              disabled={busy || (build && required.length > 0)}
              data-autofocus={build ? undefined : true}
              onClick={() => void send(build ? 'build' : 'end')}
            >
              {build ? 'Build it' : 'End plan'}
            </Button>
          </>
        )
      }
    >
      {voice ? (
        voice.body
      ) : build ? (
        <>
          <p className='m-0 text-sm text-muted'>
            The agent starts changing code, and the plan closes: no more feedback on it.{' '}
            {buildCarries(answered, decisions.length, queued, Boolean(message.trim()))}
            {onIt(agent) && (
              <span data-part='confirm-busy'>
                {' '}
                {agent === 'quiet'
                  ? `The agent hasn't been heard from in ${working} on your last message: if it's still at it, it builds after that reply.`
                  : 'The agent is still on your last message: it builds after that reply.'}
              </span>
            )}
          </p>
          {required.length > 0 && (
            <div data-part='confirm-required' className='flex flex-col gap-1 rounded-md border border-line p-3'>
              <span className='text-xs font-semibold'>Needs your answer first</span>
              <ul className='m-0 flex flex-col gap-1 pl-4 text-sm text-muted'>
                {required.map((decision) => (
                  <li key={decision.id}>
                    <span className='inline-flex flex-wrap items-center gap-2'>
                      {decision.title}
                      <Button
                        variant='ghost'
                        size='xs'
                        data-part='confirm-answer'
                        onClick={() => answerDecision(decision.id)}
                      >
                        <CornerDownRight size={12} /> Answer
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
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
    </Modal>
  );
}

/** Switching plans while a take is recorded or transcribed: it would land in the other plan's message */
function voiceConfirm() {
  const close = () => askConfirm(null);
  const switchPlan = () => {
    const { pendingPlan } = getState();
    cancelVoice();
    askConfirm(null);
    if (pendingPlan) openPlan(pendingPlan);
  };
  return {
    title: 'Throw away your recording?',
    body: <p className='m-0 text-sm text-muted'>It isn't transcribed yet. Switching plans throws it away.</p>,
    footer: (
      <>
        <Button data-part='confirm-cancel' onClick={close}>
          Keep recording
        </Button>
        <Button data-part='confirm-ok' variant='danger' data-autofocus onClick={switchPlan}>
          Throw away and switch
        </Button>
      </>
    ),
  };
}
