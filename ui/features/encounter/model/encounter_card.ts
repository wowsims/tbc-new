import { InputType, Target as TargetProto } from '@generated/proto/common';
import i18n from '@i18n/config';
import { translateTargetInputLabel } from '@i18n/localization';
import { formatDurationSeconds } from '@sim/utils/format';

import { isTargetInputShown } from './target_inputs';

const MAX_MINUTE_MARKS = 5;
const SUMMARY_NAMES = 3;

const round = (value: number) => Math.round(value * 100) / 100;
const percentOf = (proportion: number) => round(Math.min(Math.max(proportion, 0), 1) * 100);

export const fightClock = (seconds: number): string => formatDurationSeconds(seconds, { separatorStyle: 'colon', minimumUnit: 'minutes' });

// Both windows sit at the fight's end, the 35% one before the 20% one. A window with no width is left out.
export const executeWindows = (proportion20: number, proportion35: number) => {
	const below20 = percentOf(proportion20);
	const below35 = percentOf(proportion35);
	return {
		below20,
		below35,
		window20: below20 > 0 ? { left: round(100 - below20), width: below20 } : null,
		window35: below35 > below20 ? { left: round(100 - below35), width: round(below35 - below20) } : null,
	};
};

// A minute mark within half a step of the end would overlap the duration's label, so it is left out.
export const axisTicks = (duration: number) => {
	if (duration <= 0) return [{ time: 0, left: 0 }];
	const step = 60 * Math.max(1, Math.ceil(duration / 60 / MAX_MINUTE_MARKS));
	const times = [0];
	for (let time = step; time < duration - step / 2; time += step) times.push(time);
	times.push(duration);
	return times.map(time => ({ time, left: round((time / duration) * 100) }));
};

export const targetInputsText = (target: TargetProto): string =>
	target.targetInputs
		.filter(input => isTargetInputShown(target.targetInputs, input))
		.flatMap(input => {
			const label = translateTargetInputLabel(input.label);
			if (input.inputType === InputType.Bool) return input.boolValue ? [label] : [];
			if (input.inputType === InputType.Enum) return [[label, input.enumOptions[input.enumValue]].filter(Boolean).join(' ')];
			return [`${label} ${input.numberValue}`];
		})
		.join(' · ');

// Past the first names the rest are counted, so the line stays short on a phone.
export const targetsSummaryText = (targets: ReadonlyArray<TargetProto>): string => {
	const names = targets.slice(0, SUMMARY_NAMES).map(target => target.name);
	const more = targets.length - names.length;
	return [i18n.t('settings_tab.encounter.summary_targets', { count: targets.length }), ...names, ...(more > 0 ? [`+${more}`] : [])].join(' · ');
};
