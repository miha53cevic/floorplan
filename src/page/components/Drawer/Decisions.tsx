// This revision's decisions, answered here or in the plan: one answer, shown in both.
import { Button } from '../../../ui/Button.tsx';
import { Choice } from '../../../ui/Choice.tsx';
import { TextArea } from '../../../ui/TextArea.tsx';
import { answerLabel, asList, hasAnswer, openRequired } from '../../../shared/answers.ts';
import type { Decision } from '../../../shared/types.ts';
import { closed, reveal, setAnswer } from '../../actions.ts';
import { usePlanner } from '../../store.ts';

function Options({ decision }: { decision: Decision }) {
  const answer = usePlanner((state) => state.answers[decision.id]);
  const recommended = usePlanner((state) => state.defaults[decision.id]);
  const disabled = usePlanner((state) => closed(state.view));
  if (decision.kind === 'text') {
    return (
      <TextArea
        name={'decision-' + decision.id}
        rows={2}
        disabled={disabled}
        placeholder='Your answer'
        value={typeof answer === 'string' ? answer : ''}
        onChange={(event) => void setAnswer(decision.id, event.target.value)}
      />
    );
  }
  const picked = asList(answer);
  const suggested = asList(recommended);
  const answered = hasAnswer(answer);
  const multi = decision.kind === 'multi';
  return (
    <div className='grid gap-0.5'>
      {decision.options.map((option) => {
        const isRecommended = suggested.includes(option.value);
        return (
          <Choice
            key={option.value}
            type={multi ? 'checkbox' : 'radio'}
            name={'decision-' + decision.id}
            data-value={option.value}
            data-recommended={isRecommended ? '' : undefined}
            checked={picked.includes(option.value)}
            disabled={disabled}
            toggle
            label={option.label}
            hint={option.hint}
            meta={isRecommended ? <span className='text-xs text-faint'>recommended</span> : undefined}
            // the recommendation, outlined until the reader answers: as the plan shows it
            className={
              isRecommended && !answered ? 'outline-1 -outline-offset-1 outline-add outline-dashed' : undefined
            }
            onChange={(checked) => {
              if (!multi) return void setAnswer(decision.id, checked ? option.value : undefined);
              const next = checked ? [...picked, option.value] : picked.filter((value) => value !== option.value);
              void setAnswer(decision.id, next);
            }}
          />
        );
      })}
      {!disabled && (answered || suggested.length > 0) && (
        <span className='flex gap-1'>
          {answered ? (
            <Button
              variant='ghost'
              size='xs'
              data-part='clear-answer'
              onClick={() => void setAnswer(decision.id, undefined)}
            >
              Clear
            </Button>
          ) : (
            <Button
              variant='ghost'
              size='xs'
              data-part='use-recommended'
              onClick={() => void setAnswer(decision.id, multi ? suggested : suggested[0])}
            >
              Use recommended
            </Button>
          )}
        </span>
      )}
    </div>
  );
}

export function Decisions() {
  const decisions = usePlanner((state) => state.decisions);
  const answers = usePlanner((state) => state.answers);
  const revision = usePlanner((state) => state.view?.state.revision ?? 0);
  if (!decisions.length) {
    return (
      <div data-part='no-decisions' className='grid flex-1 place-items-center text-sm text-muted'>
        Nothing to decide in rev {revision}.
      </div>
    );
  }
  const answered = decisions.filter((decision) => answerLabel(decision, answers[decision.id])).length;
  const required = openRequired(decisions, answers).length;
  return (
    <section data-part='decisions' className='flex flex-col gap-4'>
      <span className='text-xs text-faint'>
        Revision {revision} · {answered} of {decisions.length} answered
        {required > 0 && <span data-part='required-left'> · {required} required left</span>}
      </span>
      {decisions.map((decision) => (
        <div
          key={decision.id}
          data-part='decision'
          data-decision-id={decision.id}
          data-answered={String(Boolean(answerLabel(decision, answers[decision.id])))}
          data-required={decision.required ? '' : undefined}
          className='flex flex-col gap-1'
        >
          <button
            type='button'
            className='flex items-center gap-2 text-left text-sm font-semibold text-text hover:underline'
            onClick={() => reveal(`[data-decision="${CSS.escape(decision.id)}"]`)}
          >
            {decision.title}
            {decision.required && (
              <span
                data-part='required'
                className='rounded-full border border-line px-2 text-xs font-medium text-danger no-underline'
              >
                required
              </span>
            )}
          </button>
          <Options decision={decision} />
        </div>
      ))}
    </section>
  );
}
