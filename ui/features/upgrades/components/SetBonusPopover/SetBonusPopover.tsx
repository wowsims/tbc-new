import { Popover as BasePopover } from '@base-ui/react/popover';
import i18n from '@i18n/config';
import { Icon } from '@ui-kit/Icon';
import { Popover, type PopoverSide } from '@ui-kit/Popover';
import { type ReactNode, type SyntheticEvent, useState } from 'react';

import { hasTouch } from '../../../../shared/pointer';
import type { SetBonusPopoverContent } from '../../model/set_bonus_popover';
import { popoverSections, setBonusPopoverText } from '../../utils/set_bonus_labels';

export interface SetBonusPopoverProps {
	content: SetBonusPopoverContent;
	children: ReactNode;
}

const POPUP_MAX_WIDTH = 'max-w-[min(30rem,calc(100vw-1rem))]';
const WIDEST_REM = Number(/min\((\d+(?:\.\d+)?)rem/.exec(POPUP_MAX_WIDTH)?.[1]);
const ANCHOR_GAP_PX = 10;
const FLIP_MARGIN_PX = 5 + 1;

const sideFor = (figure: Element): PopoverSide => {
	const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
	const windowRight = document.documentElement.clientWidth || window.innerWidth;
	const room = windowRight - figure.getBoundingClientRect().right;
	return room >= WIDEST_REM * rootPx + ANCHOR_GAP_PX + FLIP_MARGIN_PX ? 'right' : 'top';
};

export const SetBonusPopover = ({ content, children }: SetBonusPopoverProps) => {
	const [side, setSide] = useState<PopoverSide>('top');
	const measure = (event: SyntheticEvent<HTMLButtonElement>) => setSide(sideFor(event.currentTarget));
	return (
		<Popover
			trigger={
				<>
					{hasTouch() && <Icon name="circle-question" style="regular" className="mr-1" data-testid="upgrades-set-bonus-mark" />}
					{children}
				</>
			}
			triggerClassName="cursor-help text-inherit underline decoration-dotted underline-offset-2 [font:inherit] focus-visible:focus-ring"
			triggerProps={{ onPointerEnter: measure, onFocus: measure }}
			openOnHover
			side={side}
			sideOffset={ANCHOR_GAP_PX}
			maxWidth={POPUP_MAX_WIDTH}
			testId="upgrades-set-bonus-popover">
			<BasePopover.Title className="sr-only">{i18n.t('upgrades_tab.results.set_bonus_popover_title', { ns: 'upgrades' })}</BasePopover.Title>
			<div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 text-left">
				{popoverSections(setBonusPopoverText(content)).map(section => (
					<div key={section.id} className="contents">
						{section.heading && <p className="col-span-2 mt-1 mb-0 font-semibold">{section.heading}</p>}
						<dl className="contents">
							{section.lines.map(line => (
								<div key={line.id} className="contents" data-testid={line.total ? 'upgrades-set-bonus-popover-total' : undefined}>
									<dt
										data-muted={line.muted ? '' : undefined}
										data-rule-above={line.ruleAbove ? '' : undefined}
										className={
											line.total
												? 'font-semibold data-rule-above:border-t data-rule-above:border-t-border data-rule-above:pt-0.5'
												: 'font-normal data-muted:text-muted'
										}>
										{line.label}
										{line.marker && <small className="block text-muted">{line.marker}</small>}
									</dt>
									<dd
										data-muted={line.muted ? '' : undefined}
										data-rule-above={line.ruleAbove ? '' : undefined}
										className={
											line.total
												? 'm-0 text-right font-semibold tabular-nums data-rule-above:border-t data-rule-above:border-t-border data-rule-above:pt-0.5'
												: 'm-0 text-right tabular-nums data-muted:text-muted'
										}>
										{line.value}
									</dd>
								</div>
							))}
						</dl>
					</div>
				))}
			</div>
		</Popover>
	);
};
