import { InputType, Target as TargetProto, TargetInput } from '@generated/proto/common';
import i18n from '@i18n/config';
import { describe, expect, it } from 'vitest';

import { axisTicks, executeWindows, fightClock, targetInputsText, targetsSummaryText } from './encounter_card';

describe('fightClock', () => {
	it('reads as m:ss', () => {
		expect([0, 5, 180, 200].map(fightClock)).toEqual(['0:00', '0:05', '3:00', '3:20']);
	});
});

describe('executeWindows', () => {
	it('puts the 20% window at the end and the 35% window before it', () => {
		expect(executeWindows(0.2, 0.35)).toEqual({
			below20: 20,
			below35: 35,
			window20: { left: 80, width: 20 },
			window35: { left: 65, width: 15 },
		});
	});

	it('leaves out the 35% window when its proportion is below the 20% one', () => {
		const windows = executeWindows(0.3, 0.1);

		expect(windows.window20).toEqual({ left: 70, width: 30 });
		expect(windows.window35).toBeNull();
	});

	it('leaves out both windows when both proportions are 0', () => {
		expect(executeWindows(0, 0)).toMatchObject({ window20: null, window35: null });
	});

	it('keeps the proportions between 0 and 1', () => {
		expect(executeWindows(-0.1, 1.5)).toEqual({ below20: 0, below35: 100, window20: null, window35: { left: 0, width: 100 } });
	});
});

describe('axisTicks', () => {
	it('marks 0:00, every minute and the duration', () => {
		expect(axisTicks(180)).toEqual([
			{ time: 0, left: 0 },
			{ time: 60, left: 33.33 },
			{ time: 120, left: 66.67 },
			{ time: 180, left: 100 },
		]);
	});

	it('leaves out a minute mark within half a step of the end', () => {
		expect(axisTicks(200).map(tick => tick.time)).toEqual([0, 60, 120, 200]);
	});

	it('spaces the marks out on a long fight', () => {
		expect(axisTicks(600).map(tick => tick.time)).toEqual([0, 120, 240, 360, 480, 600]);
	});

	it('marks only 0:00 for a fight with no duration', () => {
		expect(axisTicks(0)).toEqual([{ time: 0, left: 0 }]);
	});
});

describe('targetInputsText', () => {
	it('lists the shown inputs, a true boolean by its label alone', () => {
		const target = TargetProto.create({
			targetInputs: [
				TargetInput.create({ label: 'Respawn', inputType: InputType.Number, numberValue: 10 }),
				TargetInput.create({ label: 'Lifetime', inputType: InputType.Number, numberValue: 20 }),
				TargetInput.create({ label: 'Apply debuffs', inputType: InputType.Bool, boolValue: true }),
				TargetInput.create({ label: 'Enrage', inputType: InputType.Bool, boolValue: false }),
				TargetInput.create({ label: 'Enrage time', inputType: InputType.Number, numberValue: 60, shownBy: 'Enrage' }),
				TargetInput.create({ label: 'Phase', inputType: InputType.Enum, enumValue: 1, enumOptions: ['One', 'Two'] }),
			],
		});

		expect(targetInputsText(target)).toBe('Respawn 10 · Lifetime 20 · Apply debuffs · Phase Two');
	});

	it('is empty for a target without inputs', () => {
		expect(targetInputsText(TargetProto.create())).toBe('');
	});
});

describe('targetsSummaryText', () => {
	const named = (...names: Array<string>) => names.map(name => TargetProto.create({ name }));
	const count = (n: number) => i18n.t('settings_tab.encounter.summary_targets', { count: n });

	it('counts the targets and names each one', () => {
		expect(targetsSummaryText(named('Dynamic Boss', 'Dynamic Add'))).toBe(`${count(2)} · Dynamic Boss · Dynamic Add`);
	});

	it('names the first three and counts the rest', () => {
		expect(targetsSummaryText(named('A', 'B', 'C', 'D', 'E'))).toBe(`${count(5)} · A · B · C · +2`);
	});
});
