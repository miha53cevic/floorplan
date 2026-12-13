// ⋯ → Report an issue…, and the banner's Report it: what happened in the reader's words, ticks for what goes with it
// (the page's last error, versions and settings, the server log's tail), and a preview of the issue exactly as it will
// read. Open on GitHub opens a new issue with it filled in (shared/report.ts); the reader submits it there. The plan
// itself is never included.
import { Check, Copy, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../ui/Button.tsx';
import { Choice } from '../../ui/Choice.tsx';
import { Modal } from '../../ui/Modal.tsx';
import { TextArea } from '../../ui/TextArea.tsx';
import { LOG_LINES } from '../../shared/report.ts';
import { closeReport, editReport, errorAgo, openIssue, reportText } from '../actions.ts';
import { usePlanner, type ReportForm } from '../store.ts';

export function ReportDialog() {
  const report = usePlanner((state) => state.report);
  return (
    <Modal
      open={report !== null}
      onClose={closeReport}
      part='report'
      width='md'
      title='Report an issue'
      description='Opens a new issue on GitHub with this filled in. Nothing is sent until you submit it there.'
      footer={<Footer key={report?.opened} />}
    >
      {report && <Body report={report} />}
    </Modal>
  );
}

function Body({ report }: { report: ReportForm }) {
  const lastError = usePlanner((state) => state.lastError);
  const body = usePlanner(reportText);
  const { include, env } = report;
  const lines = env?.log.length ?? 0;
  return (
    <div className='flex flex-col gap-3'>
      <TextArea
        name='report-text'
        data-autofocus
        rows={3}
        placeholder='What happened, and what did you expect?'
        value={report.what}
        onChange={(event) => editReport({ what: event.target.value })}
      />
      <div className='flex flex-col gap-1'>
        <span className='text-xs font-semibold'>Include</span>
        {lastError && (
          <Choice
            type='checkbox'
            id='report-error'
            checked={include.error}
            onChange={(error) => editReport({ include: { error } })}
            label='The last error on this page'
            hint={`“${lastError.message}” · ${errorAgo(lastError.at)}`}
          />
        )}
        <Choice
          type='checkbox'
          id='report-env'
          checked={include.env}
          onChange={(on) => editReport({ include: { env: on } })}
          label='Versions and settings'
          hint='floorplan, macOS, Bun, browser, live mocks and voice'
        />
        <Choice
          type='checkbox'
          id='report-log'
          checked={include.log && lines > 0}
          disabled={lines === 0}
          onChange={(log) => editReport({ include: { log } })}
          label='Server log'
          hint={
            env && lines === 0
              ? 'Nothing logged yet'
              : `Last ${lines || LOG_LINES} lines of .floorplan/server.log, home folder as ~`
          }
        />
      </div>
      <details className='rounded-md border border-line'>
        <summary className='cursor-pointer px-3 py-2 text-sm text-muted'>Preview what goes in the issue</summary>
        <pre
          data-part='report-preview'
          className='m-0 max-h-[220px] overflow-auto border-t border-line px-3 py-2 font-mono text-xs whitespace-pre-wrap text-muted'
        >
          {body}
        </pre>
      </details>
    </div>
  );
}

function Footer() {
  const what = usePlanner((state) => state.report?.what ?? '');
  const body = usePlanner(reportText);
  const [copied, setCopied] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const copy = async () => {
    await navigator.clipboard?.writeText(body).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  return (
    <>
      <span className='min-w-0 flex-1 text-xs text-faint'>
        {opened ? (
          <>
            Opened on GitHub. Didn't open?{' '}
            <a href={opened} target='_blank' rel='noopener noreferrer' className='text-accent'>
              Open the issue
            </a>
          </>
        ) : (
          'Plans are never attached.'
        )}
      </span>
      <Button data-part='report-copy' onClick={() => void copy()}>
        {copied ? <Check size={14} /> : <Copy size={14} />}
        {copied ? 'Copied' : 'Copy'}
      </Button>
      <Button
        data-part='report-open'
        variant='primary'
        disabled={what.trim() === ''}
        onClick={() => void openIssue(what, body).then(setOpened)}
      >
        <ExternalLink size={14} /> Open on GitHub
      </Button>
    </>
  );
}
