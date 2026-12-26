import i18n from '@i18n/config';
import { Box } from '@ui-kit/Box';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import clsx from 'clsx';
import { useId } from 'react';

import type { DropsCardView, DropsStripEntry } from '../../model/drops/results';
import { formatBulkPct } from '../../model/results/format';
import { DropsGainText } from '../DropsGainText';
import { DropsItemIcon } from '../DropsItemIcon';

export interface DropsSourceCardViewProps extends Pick<DropsCardView, 'label' | 'best' | 'upgrades' | 'total'> {
	/** Null hides it. */
	rank: number | null;
	/** Every item the source dropped, best first, then the worn ones. */
	strip: ReadonlyArray<
		Omit<DropsStripEntry, 'best'> & {
			/** Equips the item's best row. It is absent on a worn item. */
			onEquip?: () => void;
		}
	>;
	/** The source's upgrades simmed together as one set, or absent when the run simmed none for it. */
	combined?: DropsCardView['combined'];
	filtering: boolean;
	onFilter: () => void;
}

const t = (key: string, options: { count?: number; name?: string; items?: string; included?: number; total?: number } = {}) =>
	i18n.t(`bulk_tab.drops.results.${key}`, options);

// "N of M are upgrades" reads `upgrades` of `total`, whose M counts the worn items too.
// The card filters through a button laid under its content, so each icon's [+] equip button can sit on top of it. The [+]
// always shows, as a touch screen has no hover. Under the pointer or the keyboard focus it widens to a bar that reads "Equip".
// The combined gain and its (i) do not wrap apart. The "N of M upgrades worn together" note sits right, under the upgrades count.
export const DropsSourceCardView = ({ rank, label, strip, best, upgrades, total, combined, filtering, onFilter }: DropsSourceCardViewProps) => {
	const tooltipId = useId();
	const combinedTooltipId = useId();
	return (
		<Box
			className={clsx(
				'relative flex flex-col gap-2 text-left text-foreground',
				'hover:border-primary has-focus-visible:border-primary data-filtering:border-primary data-[upgrade=none]:opacity-60',
			)}
			testId="drops-source-card"
			data-upgrade={best === null ? 'none' : undefined}
			data-filtering={filtering ? '' : undefined}>
			<Button
				variant="unstyled"
				className="absolute inset-0 focus-visible:focus-ring"
				aria-pressed={filtering}
				aria-label={label.label}
				data-testid="drops-source-filter-button"
				onClick={onFilter}
			/>
			<span className="flex items-baseline gap-2">
				{rank !== null && (
					<span className="text-sm text-gray-400" data-testid="drops-source-rank">
						{rank}
					</span>
				)}
				<span className="min-w-0 truncate font-bold" data-testid="drops-source-label">
					{label.label}
				</span>
			</span>
			<span className="truncate text-xs text-gray-400">{label.detail}</span>
			<span className="flex flex-wrap gap-2">
				{strip.map(entry => (
					<span
						key={entry.itemId}
						className="group/tile pointer-events-none relative flex min-w-14 flex-col items-center gap-1 text-xs"
						data-testid="drops-source-strip-item"
						data-worn={entry.gainPct === null ? '' : undefined}
						data-upgrade={entry.upgrade ? '' : undefined}>
						<DropsItemIcon
							id={entry.itemId}
							item={entry.item}
							randomSuffixId={entry.randomSuffix?.id}
							name={entry.name}
							size="md"
							className={clsx('pointer-events-auto', entry.gainPct === null && 'opacity-50', entry.upgrade && 'ring-1 ring-success')}
							testId="drops-source-strip-icon">
							{entry.onEquip && (
								<Button
									variant="unstyled"
									className={clsx(
										'group/equip pointer-events-auto absolute right-0 bottom-0 flex h-6 min-w-6 items-center justify-center bg-black/75 text-2xs text-white',
										'group-hover/tile:left-0 hover:text-primary focus-visible:left-0 focus-visible:focus-ring',
									)}
									aria-label={t('equip_item', { name: entry.name })}
									{...tooltipAnchorProps(tooltipId, t('equip_item', { name: entry.name }))}
									data-testid="drops-source-equip"
									onClick={entry.onEquip}>
									<Icon name="plus" className="group-hover/tile:hidden group-focus-visible/equip:hidden" />
									<span className="hidden group-hover/tile:inline group-focus-visible/equip:inline" aria-hidden>
										{i18n.t('bulk_tab.results.equip_button')}
									</span>
								</Button>
							)}
						</DropsItemIcon>
						<span className={clsx('whitespace-nowrap tabular-nums', entry.upgrade ? 'text-success' : 'text-gray-400')}>
							{entry.gainPct === null ? i18n.t('bulk_tab.drops.worn') : formatBulkPct(entry.gainPct)}
						</span>
					</span>
				))}
			</span>
			<span className="mt-auto flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
				{best ? (
					<span>
						{t('best')} <DropsGainText pct={best.pct} value={best.value} />
					</span>
				) : (
					<span className="text-gray-400">{t('no_upgrade')}</span>
				)}
				<span className="text-xs text-gray-400" data-testid="drops-source-upgrades">
					{t('card_upgrades', { count: upgrades, total })}
				</span>
			</span>
			{combined && (
				<span className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm" data-testid="drops-source-combined">
					<span>
						{t('combined_gain')}{' '}
						<span className="whitespace-nowrap">
							{combined.failsConstraints ? (
								<span className="text-gray-400">—</span>
							) : (
								<DropsGainText
									pct={combined.pct}
									marginPct={combined.marginPct}
									value={combined.value}
									tone={combined.proven ? 'positive' : 'muted'}
								/>
							)}{' '}
							{/* Positioned, so it sits over the card's filter button. */}
							<Button
								variant="unstyled"
								className="relative text-gray-400 hover:text-primary focus-visible:focus-ring"
								aria-label={t('combined_help')}
								{...tooltipAnchorProps(combinedTooltipId)}>
								<Icon name="circle-info" />
							</Button>
						</span>
					</span>
					{combined.failsConstraints && (
						<span className="text-xs text-warning" data-testid="drops-source-combined-constraints">
							{t('combined_constraints')}
						</span>
					)}
					{combined.leftOut.length > 0 && (
						<span className="ml-auto text-xs text-gray-400" data-testid="drops-source-combined-partial">
							{t('combined_partial', { included: combined.items.length, total: combined.items.length + combined.leftOut.length })}
						</span>
					)}
				</span>
			)}
			<Tooltip id={tooltipId} />
			{combined && (
				<Tooltip
					id={combinedTooltipId}
					content={
						<span className="grid max-w-xs gap-1">
							<span>{t('combined_tooltip')}</span>
							{!combined.proven && !combined.failsConstraints && <span>{t('combined_unproven')}</span>}
							<span>{t('combined_items', { items: combined.items.join(', ') })}</span>
							{combined.leftOut.length > 0 && <span>{t('combined_left_out', { items: combined.leftOut.join(', ') })}</span>}
						</span>
					}
				/>
			)}
		</Box>
	);
};
