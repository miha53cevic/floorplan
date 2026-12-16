// Attached files, in the composer and in the chat. The composer's row shows what waits for the mode it's in (the
// message's, the new comment's, or the edited comment's own), each with × on hover; the paperclip picks files, and
// paste and drop (Composer) attach too. An image is a thumbnail that opens the lightbox; any other file is a chip
// with its name and size, which in the chat is a link that saves it. Files are uploaded as they're attached
// (actions.ts attachFiles), so the row is read from the plan's state like the queued comments.
import { CircleAlert, FileText, Paperclip, X } from 'lucide-react';
import { useMemo, useRef } from 'react';
import { IconButton } from '../../../ui/IconButton.tsx';
import { tipAttrs } from '../../../ui/Tip.tsx';
import { cn } from '../../../ui/cn.ts';
import { fileSize, isImage } from '../../../shared/attachments.ts';
import type { Attachment } from '../../../shared/types.ts';
import {
  attachFiles,
  attachmentUrl,
  dismissRefused,
  openLightbox,
  removeAttachment,
  type AttachTo,
} from '../../actions.ts';
import { usePlanner } from '../../store.ts';

const EMPTY: Attachment[] = [];

/** What waits for a mode: the message's or the new comment's pending ones, or a queued comment's own */
export function useAttachments(to: AttachTo): Attachment[] {
  const view = usePlanner((state) => state.view?.state);
  const comment = typeof to === 'string' ? null : to.comment;
  const kind = typeof to === 'string' ? to : null;
  return useMemo(() => {
    if (!view) return EMPTY;
    if (comment) return view.queue.find((queued) => queued.id === comment)?.attachments ?? EMPTY;
    return view.attachments.filter((one) => one.for === kind);
  }, [view, comment, kind]);
}

const Remove = ({ attachment }: { attachment: Attachment }) => (
  <button
    type='button'
    data-part='remove-attachment'
    aria-label={`Remove ${attachment.name}`}
    onClick={() => void removeAttachment(attachment.id)}
    className='absolute top-1 right-1 inline-grid size-4 place-items-center rounded-full bg-raised text-text opacity-0 shadow-2 group-hover:opacity-100 focus-visible:opacity-100'
  >
    <X size={10} strokeWidth={3} />
  </button>
);

/** One attachment: an image's thumbnail (a click opens the lightbox) or a file's chip; `removable` in the composer */
export function AttachmentTile({
  attachment,
  removable = false,
  big = false,
}: {
  attachment: Attachment;
  removable?: boolean;
  /** the chat's: bigger thumbnails, and a file's chip saves it */
  big?: boolean;
}) {
  const name = usePlanner((state) => state.view?.name ?? '');
  const url = attachmentUrl(name, attachment.id);
  const height = big ? 'h-[80px]' : 'h-[56px]';
  if (isImage(attachment)) {
    return (
      <span
        data-part='attachment'
        data-kind='image'
        className={cn(
          'group relative block flex-none overflow-hidden rounded-md border border-line bg-surface-2',
          height,
          big ? 'w-[112px]' : 'w-[56px]',
        )}
      >
        <button
          type='button'
          aria-label={`View ${attachment.name}`}
          className='block size-full cursor-zoom-in'
          onClick={() => openLightbox(url)}
        >
          <img src={url} alt={attachment.name} className='size-full object-cover' />
        </button>
        {removable && <Remove attachment={attachment} />}
      </span>
    );
  }
  const chip = (
    <span
      data-part='attachment'
      data-kind='file'
      className={cn(
        'group relative flex max-w-[192px] flex-none items-center gap-2 rounded-md border border-line bg-surface-2 py-2 pl-2',
        height,
        removable ? 'pr-6' : 'pr-3',
      )}
    >
      <span className='inline-grid size-control-sm flex-none place-items-center rounded-sm bg-surface text-muted'>
        <FileText size={16} />
      </span>
      <span className='flex min-w-0 flex-col text-left'>
        <span className='truncate text-xs text-text'>{attachment.name}</span>
        <span className='text-2xs text-faint'>{fileSize(attachment.bytes)}</span>
      </span>
      {removable && <Remove attachment={attachment} />}
    </span>
  );
  return big ? (
    <a href={url} download={attachment.name} className='block flex-none hover:opacity-80'>
      {chip}
    </a>
  ) : (
    chip
  );
}

/** The composer's row: what waits for this mode, then what the last attach left out */
export function AttachmentRow({ to }: { to: AttachTo }) {
  const attachments = useAttachments(to);
  const refused = usePlanner((state) => state.attachRefused);
  return (
    <>
      {attachments.length > 0 && (
        <div data-part='attachments' className='flex flex-wrap gap-2'>
          {attachments.map((attachment) => (
            <AttachmentTile key={attachment.id} attachment={attachment} removable />
          ))}
        </div>
      )}
      {refused && (
        <div data-part='attach-refused' role='alert' className='flex items-center gap-2 text-xs text-danger'>
          <CircleAlert size={13} className='flex-none' />
          <span className='min-w-0 flex-1'>{refused}</span>
          <IconButton size='sm' label='Dismiss' onClick={dismissRefused}>
            <X size={12} />
          </IconButton>
        </div>
      )}
    </>
  );
}

/** The paperclip: picks files for the composer's mode */
export function AttachButton({ to }: { to: AttachTo }) {
  const input = useRef<HTMLInputElement>(null);
  const label = 'Attach files, up to 20 MB each · or paste, or drop';
  return (
    <>
      <input
        ref={input}
        type='file'
        multiple
        hidden
        data-part='attach-input'
        onChange={(event) => {
          void attachFiles([...(event.target.files ?? [])], to);
          event.target.value = '';
        }}
      />
      <button
        type='button'
        data-part='attach'
        aria-label='Attach files'
        {...tipAttrs(label, { side: 'end' })}
        className='inline-grid size-control-sm flex-none place-items-center rounded-full text-muted motion-colors hover:bg-hover-bg hover:text-text'
        onClick={() => input.current?.click()}
      >
        <Paperclip size={15} />
      </button>
    </>
  );
}
