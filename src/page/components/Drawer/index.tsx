// The drawer: Chat (what was said) or Decisions (this revision's, answered here), over the plan on the
// right. The top bar's pair and 1 / 2 open a side, or close it when it's the one shown; Esc closes it.
// Its left edge is the Resizer: drag it, or focus it and use the arrow keys.
import { X } from 'lucide-react';
import { useRef, useState, type RefObject } from 'react';
import { IconButton } from '../../../ui/IconButton.tsx';
import { cn } from '../../../ui/cn.ts';
import { RAIL_WIDTH, DEFAULT_SETTINGS } from '../../../shared/settings.ts';
import { closeDrawer, railWidthAt, saveSettings, setDrawerWidth } from '../../actions.ts';
import { useAgent } from '../../hooks/useAgent.ts';
import { useStickToBottom } from '../../hooks/useStickToBottom.ts';
import { usePlanner } from '../../store.ts';
import { Resizer } from '../Resizer.tsx';
import { Conversation } from './Conversation.tsx';
import { Decisions } from './Decisions.tsx';

/** The chat follows the conversation: to its end when shown, on a send or a pick; with what's new while at the end. */
function useChatScroll(panel: RefObject<HTMLDivElement | null>) {
  const tab = usePlanner((state) => state.railTab);
  const name = usePlanner((state) => state.view?.name);
  const sends = usePlanner((state) => state.view?.state.conversation.filter((entry) => entry.from === 'user').length);
  const entries = usePlanner((state) => state.view?.state.conversation.length);
  const { agent } = useAgent();
  useStickToBottom(panel, tab === 'chat', [tab, name, sends], [entries, agent]);
}

export function Drawer({ width }: { width: number }) {
  const tab = usePlanner((state) => state.railTab);
  const panel = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useChatScroll(panel);
  return (
    <aside
      id='drawer'
      data-part='drawer'
      data-tab={tab}
      // over the plan, never wider than leaves a strip of it showing
      style={{ width }}
      className='absolute inset-y-0 right-0 z-(--z-sticky) flex max-w-[calc(100%-120px)] bg-bg shadow-3'
    >
      <Resizer
        id='drawer-resizer'
        label='Resize the drawer'
        panelId='drawer'
        hidden={false}
        width={width}
        limits={RAIL_WIDTH}
        initial={DEFAULT_SETTINGS.railWidth}
        widthAt={railWidthAt}
        onResized={(next) => void saveSettings({ railWidth: next })}
        onKeyResize={setDrawerWidth}
      />
      <div className='flex min-w-0 flex-1 flex-col'>
        <div
          className={cn(
            'flex flex-none items-center gap-2 border-b py-2 pr-2 pl-4 motion-colors',
            scrolled ? 'border-line' : 'border-transparent',
          )}
        >
          <h2 data-part='drawer-title' className='m-0 flex-1 text-sm font-semibold'>
            {tab === 'chat' ? 'Chat' : 'Decisions'}
          </h2>
          <IconButton size='sm' label='Close the drawer' shortcut='Esc' data-part='drawer-close' onClick={closeDrawer}>
            <X size={14} />
          </IconButton>
        </div>
        <div
          ref={panel}
          role='region'
          aria-label={tab === 'chat' ? 'Chat' : 'Decisions'}
          className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4'
          onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 0)}
        >
          {tab === 'chat' ? <Conversation /> : <Decisions />}
        </div>
      </div>
    </aside>
  );
}
