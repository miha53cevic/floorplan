// The planner on its way, in its own shape, as lens's ReviewSkeleton: what is known is real (the mark,
// the name in the URL, whether the rail is open and how wide), the rest placeholders in the boxes the
// page will fill, so little moves when it does. Only where nothing is on screen yet (ui/Skeleton).
import { Brand } from '../../ui/Brand.tsx';
import { Skeleton } from '../../ui/Skeleton.tsx';
import { TopBar, TopBarDivider } from '../../ui/TopBar.tsx';

// where an icon button will be
const ICON_SLOT = 'grid size-control flex-none place-items-center';
const Icon = () => (
  <span className={ICON_SLOT}>
    <Skeleton size='icon' />
  </span>
);

/** Top's shape: the mark, the plan's name (when the URL has it), rev, then Comment, the rail's button, the theme and ⋯. */
export function TopSkeleton({ name }: { name: string | null }) {
  return (
    <TopBar>
      <Brand />
      {name ? <span className='truncate px-2 text-md font-semibold'>{name}</span> : <Skeleton size='sm' width='14ch' />}
      <Skeleton className='text-sm' width='4ch' />
      <span className='flex-1' />
      <Skeleton size='sm' width='104px' />
      <Icon />
      <TopBarDivider />
      <Icon />
      <Icon />
    </TopBar>
  );
}

/** A plan on its way, in planner.css's shape: its 960px main, an eyebrow, a title, a lede, cards, a decision. */
export function PlanSkeleton() {
  return (
    <div data-part='plan-skeleton' aria-busy='true' className='absolute inset-0 overflow-hidden bg-bg p-8'>
      <div className='mx-auto grid max-w-[960px] gap-8'>
        <div className='grid gap-3'>
          <Skeleton className='text-xs' width='12ch' />
          <Skeleton className='text-2xl' width='22ch' />
          <div className='grid gap-3 py-1'>
            <Skeleton width='96%' />
            <Skeleton width='88%' />
            <Skeleton width='54%' />
          </div>
        </div>
        <div className='grid gap-3'>
          <Skeleton className='text-xl' width='16ch' />
          <div className='grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-3'>
            {['70%', '82%', '64%'].map((width) => (
              <div key={width} className='grid gap-3 rounded-md border border-line bg-surface p-5'>
                <Skeleton width='12ch' />
                <Skeleton />
                <Skeleton width={width} />
              </div>
            ))}
          </div>
        </div>
        <div className='grid gap-3'>
          <Skeleton className='text-xl' width='20ch' />
          {['46%', '58%'].map((width) => (
            <div key={width} className='flex items-center gap-3 rounded-md border border-line p-3'>
              <Skeleton size='icon' round />
              <Skeleton width={width} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The rail's shape, at its width: the tabs, a turn of the chat, the message box and Build it. */
export function RailSkeleton({ width }: { width: number }) {
  return (
    <aside id='rail' data-part='rail-skeleton' style={{ width }} className='flex flex-none flex-col bg-bg'>
      <div className='flex-none px-3 py-3'>
        <Skeleton size='md' round />
      </div>
      <div className='flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-3 text-md'>
        <div className='flex flex-col gap-3'>
          <Skeleton className='text-xs' width='9ch' />
          <Skeleton width='92%' />
          <Skeleton width='60%' />
        </div>
      </div>
      <div className='flex flex-none flex-col gap-2 border-t border-line p-3'>
        <Skeleton size='lg' className='h-[72px] rounded-lg' />
        <div className='flex items-center gap-2'>
          <Skeleton className='text-xs' width='14ch' />
          <span className='flex-1' />
          <Skeleton size='sm' width='88px' />
        </div>
      </div>
    </aside>
  );
}
