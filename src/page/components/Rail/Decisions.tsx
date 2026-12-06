// This revision's decisions, answered here or in the plan: one answer, shown in both.
import { Choice } from '../../../ui/Choice.tsx';
import { TextArea } from '../../../ui/TextArea.tsx';
import { answerLabel } from '../../../shared/answers.ts';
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
  const picked = answer === undefined ? [] : Array.isArray(answer) ? answer : [answer];
  const suggested = recommended === undefined ? [] : Array.isArray(recommended) ? recommended : [recommended];
  const multi = decision.kind === 'multi';
  return (
    <div className='grid gap-0.5'>
      {decision.options.map((option) => (
        <Choice
          key={option.value}
          type={multi ? 'checkbox' : 'radio'}
          name={'decision-' + decision.id}
          data-value={option.value}
          checked={picked.includes(option.value)}
          disabled={disabled}
          label={option.label}
          hint={option.hint}
          meta={suggested.includes(option.value) ? <span className='text-xs text-faint'>recommended</span> : undefined}
          onChange={(checked) => {
            if (!multi) return void setAnswer(decision.id, option.value);
            const next = checked ? [...picked, option.value] : picked.filter((value) => value !== option.value);
            void setAnswer(decision.id, next);
          }}
        />
      ))}
    </div>
  );
}

export function Decisions() {
  const decisions = usePlanner((state) => state.decisions);
  const answers = usePlanner((state) => state.answers);
  const revision = usePlanner((state) => state.view?.state.revision ?? 0);
  if (!decisions.length) return <span className='text-sm text-muted'>This revision asks nothing.</span>;
  const answered = decisions.filter((decision) => answerLabel(decision, answers[decision.id])).length;
  return (
    <section data-part='decisions' className='flex flex-col gap-4'>
      <span className='text-xs text-faint'>
        Revision {revision} · {answered} of {decisions.length} answered
      </span>
      {decisions.map((decision) => (
        <div
          key={decision.id}
          data-part='decision'
          data-decision-id={decision.id}
          data-answered={String(Boolean(answerLabel(decision, answers[decision.id])))}
          className='flex flex-col gap-1'
        >
          <button
            type='button'
            className='text-left text-sm font-semibold text-text hover:underline'
            onClick={() => reveal(`[data-decision="${CSS.escape(decision.id)}"]`)}
          >
            {decision.title}
          </button>
          <Options decision={decision} />
        </div>
      ))}
    </section>
  );
}
