import { MARK_DOOR, MARK_VIEWBOX, MARK_WALLS } from '../shared/mark.ts';
import { cn } from './cn.ts';

interface BrandProps {
  /** A heading where the name is the screen's title (Start), a span in a bar */
  as?: 'span' | 'h1';
  className?: string;
}

/** The name, as every page writes it: the mark, then floorplan with lens's accent dot. */
export function Brand({ as: Tag = 'span', className }: BrandProps) {
  return (
    <Tag
      data-part='brand'
      className={cn(
        'm-0 mr-1 flex flex-none items-center gap-2 font-serif text-xl leading-none font-bold tracking-[-0.01em]',
        className,
      )}
    >
      <svg viewBox={MARK_VIEWBOX} className='size-5 flex-none' aria-hidden='true'>
        <g fill='none' strokeWidth={5} strokeLinecap='round' strokeLinejoin='round'>
          <path d={MARK_WALLS} className='stroke-text' />
          <path d={MARK_DOOR} className='stroke-accent' />
        </g>
      </svg>
      <span>
        floorplan<em className='text-accent not-italic'>.</em>
      </span>
    </Tag>
  );
}
