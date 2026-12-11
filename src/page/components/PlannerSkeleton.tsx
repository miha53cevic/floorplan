// The planner on its way, in its own shape, as lens's ReviewSkeleton: what is known is real (the mark,
// the name in the URL), the rest placeholders in the boxes the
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

/** Top's shape: the mark, the plan's name (when the URL has it), rev, then the drawer's pair, Comment, Build it, the theme and ⋯. */
export function TopSkeleton({ name }: { name: string | null }) {
  return (
    <TopBar>
      <Brand />
      {name ? <span className='truncate px-2 text-md font-semibold'>{name}</span> : <Skeleton size='sm' width='14ch' />}
      <Skeleton className='text-sm' width='4ch' />
      <span className='flex-1' />
      <Skeleton size='sm' width='62px' />
      <Skeleton size='sm' width='104px' />
      <Skeleton size='sm' width='88px' />
      <TopBarDivider />
      <Icon />
      <Icon />
    </TopBar>
  );
}

/** A plan on its way, in planner.css's shape: its 1152px main, an eyebrow, a title, a lede, cards, a decision. */
export function PlanSkeleton() {
  return (
    <div data-part='plan-skeleton' aria-busy='true' className='absolute inset-0 overflow-hidden bg-bg p-8'>
      <div className='mx-auto grid max-w-[1152px] gap-8'>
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
