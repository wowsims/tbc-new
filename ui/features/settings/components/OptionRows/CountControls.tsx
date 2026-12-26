import type { IconPickerConfig } from '@features/inputs/configs';
import { countCap, isTypedCount } from '@features/settings/model/ranks';
import i18n from '@i18n/config';
import type { Player } from '@sim/player/player';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { NumberField } from '@ui-kit/TextField';

export interface CountControlsProps {
	config: IconPickerConfig<Player<any>, any>;
	/** The count, above 0 while the input is on. */
	level: number;
	set: (level: number) => void;
	disabled: boolean;
}

/** The − count + of an input that counts (Innervates, Mana Tide Totems), up to its cap, or a box to type a large one in (a Shadow Priest's DPS). */
export const CountControls = ({ config, level, set, disabled }: CountControlsProps) => {
	const cap = countCap(config);
	if (isTypedCount(config)) {
		return (
			<span className="shrink-0" data-row-control>
				<NumberField
					size="xs"
					inputClassName="w-16"
					aria-label={config.label}
					positive
					value={level}
					onChange={next => set(cap === undefined ? next : Math.min(next, cap))}
					disabled={disabled}
				/>
			</span>
		);
	}
	return (
		// Reaches the box's edges, so a press just beside a button does not turn the input off.
		<span className="-m-2 flex shrink-0 items-center gap-1 p-2" data-row-control>
			<Button variant="link" size="xs" iconOnly aria-label={i18n.t('settings_tab.rows.less')} disabled={disabled} onClick={() => set(level - 1)}>
				<Icon name="minus" />
			</Button>
			<span className="w-4 text-center text-sm tabular-nums">{level}</span>
			<Button
				variant="link"
				size="xs"
				iconOnly
				aria-label={i18n.t('settings_tab.rows.more')}
				disabled={disabled || (cap !== undefined && level >= cap)}
				onClick={() => set(level + 1)}>
				<Icon name="plus" />
			</Button>
		</span>
	);
};
