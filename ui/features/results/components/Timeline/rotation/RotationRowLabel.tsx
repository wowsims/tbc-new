import i18n from '@i18n/config';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { tooltipAnchorProps } from '@ui-kit/Tooltip';
import type { ClassValue } from 'clsx';
import clsx from 'clsx';
import type { ReactNode } from 'react';

export interface RotationRowLabelProps {
	text: string;
	icon?: ReactNode;
	/** A row that can be hidden shows the eye toggle. A header and the width measurer pass nothing. */
	onHide?: () => void;
	/** The rotation's one `<Tooltip>`, which names the eye toggle. */
	hideTooltipId?: string;
	className?: ClassValue;
	header?: boolean;
	measuring?: boolean;
}

/**
 * The sticky first column of every row. Its width, padding and gap are shared with `.rotation-corner`
 * — the ruler only lines up with the tracks while the two stay identical.
 */
export const RotationRowLabel = ({ text, icon, onHide, hideTooltipId, className, header, measuring }: RotationRowLabelProps) => (
	<div
		className={clsx(
			measuring ? 'box-border flex w-max shrink-0 grow-0 basis-auto items-center gap-1 pr-2' : 'ui-timeline-label-col sticky left-0 z-3',
			'overflow-hidden bg-background font-bold whitespace-nowrap',
			header ? 'text-sm uppercase' : 'text-[13px]',
			className,
		)}>
		{onHide && (
			<Button
				iconOnly
				aria-label={i18n.t('results_tab.details.timeline.hide_row_named', { row: text })}
				data-testid="rotation-row-hide"
				className="flex-none p-0 text-white hover:text-link-danger"
				onClick={onHide}
				{...tooltipAnchorProps(hideTooltipId, i18n.t('results_tab.details.timeline.hide_row'))}>
				<Icon name="eye-slash" />
			</Button>
		)}
		{icon}
		<span
			data-testid="rotation-label-text"
			className="overflow-hidden text-ellipsis max-lg:hidden"
			// A label cut short by the column shows its full text as a native title. The rotation's shared
			// tooltip reads its anchor once the pointer enters, before the width is known.
			onMouseEnter={event => {
				const label = event.currentTarget;
				if (label.scrollWidth > label.clientWidth) label.title = text;
				else label.removeAttribute('title');
			}}>
			{text}
		</span>
	</div>
);
