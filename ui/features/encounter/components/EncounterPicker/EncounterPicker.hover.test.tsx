import { Encounter as EncounterProto, InputType, PresetEncounter, PresetTarget, Target as TargetProto, TargetInput } from '@generated/proto/common';
import { renderWithHost } from '@testing/react';
import { displayMetricsSim } from '@testing/sim/fake_host';
import { hoverUntil } from '@testing/tooltip';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EncounterPicker } from './EncounterPicker';

vi.mock('@sim/state/subscriptions', async () => (await import('@testing/sim/subscriptions')).mockSubscriptions());
vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));
const trackEvent = vi.hoisted(() => vi.fn());
vi.mock('../../../../tracking/utils', () => ({ trackEvent }));

const PRESETS = [
	PresetEncounter.create({
		path: 'Raid/Council',
		targets: [PresetTarget.create({ target: TargetProto.create({ name: 'Illidari Council', level: 73, swingSpeed: 2 }) })],
	}),
];

class FakeEncounter {
	proto = EncounterProto.create({ duration: 240, targets: [TargetProto.create({ name: 'Dummy', level: 73 })] });
	readonly sim = {
		db: { getAllPresetEncounters: () => PRESETS },
		...displayMetricsSim(),
	};
	toProto() {
		return this.proto;
	}
	getDuration() {
		return 240;
	}
	getDurationVariation() {
		return 0;
	}
	getExecuteProportion20() {
		return 0.2;
	}
	getExecuteProportion35() {
		return 0.35;
	}
	matchesPreset() {
		return false;
	}
	applyPreset = vi.fn();
	getTargets() {
		return this.proto.targets;
	}
	getTarget(index: number) {
		return this.proto.targets[index];
	}
	modifyTarget(index: number, apply: (target: TargetProto) => void) {
		apply(this.proto.targets[index]);
	}
}

let encounter: FakeEncounter;
const parts = () => ({
	sim: { ...encounter.sim, encounter },
	player: { getPlayerSpec: () => ({ isHealingSpec: false, isTankSpec: false }), canEnableTargetDummies: () => false, shouldEnableTargetDummies: () => false },
});

beforeEach(() => {
	encounter = new FakeEncounter();
});

const openPresetField = async (testId: string) => {
	await userEvent.click(document.getElementById(testId)!);
	return screen.getAllByRole('option');
};

describe('encounter preset hover card', () => {
	it('shows the card for a hovered preset, without touching the encounter', async () => {
		renderWithHost(<EncounterPicker />, parts());
		const before = EncounterProto.clone(encounter.toProto());
		const options = await openPresetField('encounter-preset-encouter');

		await hoverUntil(options[1], () => screen.getByTestId('encounter-card'));

		const card = screen.getByTestId('encounter-card');
		expect(card.textContent).toContain('Raid/Council');
		expect(card.textContent).toContain('Illidari Council');
		expect(card.textContent).toContain('4:00');
		expect(EncounterProto.equals(encounter.toProto(), before)).toBe(true);
		expect(encounter.applyPreset).not.toHaveBeenCalled();
	});

	it('shows no card for Custom', async () => {
		renderWithHost(<EncounterPicker />, parts());
		const options = await openPresetField('encounter-preset-encouter');

		await hoverUntil(options[1], () => screen.getByTestId('encounter-card'));

		await hoverUntil(options[0], () => expect(screen.queryByTestId('encounter-card')).toBeNull());
	});
});

it('offers the encounter presets to a healing sim, which shows no damage metrics', async () => {
	const { sim, player } = parts();
	renderWithHost(<EncounterPicker />, {
		sim: { ...sim, getShowDamageMetrics: () => false },
		player: { ...player, getPlayerSpec: () => ({ isHealingSpec: true, isTankSpec: false }) },
	});
	await userEvent.click((await openPresetField('encounter-preset-encouter'))[1]);
	expect(encounter.applyPreset).toHaveBeenCalledWith(PRESETS[0]);
});

it('reports a picked preset by its path', async () => {
	renderWithHost(<EncounterPicker />, parts());
	await userEvent.click((await openPresetField('encounter-preset-encouter'))[1]);
	expect(trackEvent).toHaveBeenCalledWith({ action: 'settings', category: 'encounter', label: 'preset', value: 'Raid/Council' });
});

it('asks how long the target is in each execute phase, whatever the spec', () => {
	renderWithHost(<EncounterPicker />, parts());
	expect(document.querySelector<HTMLInputElement>('#encounter-execute-proportion')!.value).toBe('20');
	expect(document.querySelector<HTMLInputElement>('#encounter-execute-proportion-35')!.value).toBe('35');
});

describe('encounter options', () => {
	it('leaves the group out while the target declares no input', () => {
		renderWithHost(<EncounterPicker />, parts());
		expect(screen.queryByTestId('encounter-options')).toBeNull();
	});

	it('heads the shown inputs, the fields first and the Bool inputs at xs in the flags row below them', () => {
		encounter.proto.targets[0].targetInputs = [
			TargetInput.create({ label: 'Respawn', inputType: InputType.Number, numberValue: 10 }),
			TargetInput.create({ label: 'Apply', inputType: InputType.Bool, boolValue: true }),
			TargetInput.create({ label: 'Delay', inputType: InputType.Number, numberValue: 2, shownBy: 'Apply' }),
			TargetInput.create({ label: 'Hidden', inputType: InputType.Number, numberValue: 9, shownBy: 'Nothing' }),
			TargetInput.create({ label: 'Kill share', inputType: InputType.Number, numberValue: 20 }),
		];
		renderWithHost(<EncounterPicker />, parts());

		const [heading, grid, flags] = [...screen.getByTestId('encounter-options').children];
		expect(heading.textContent).toBe('settings_tab.encounter.groups.target_options');
		expect([...grid.querySelectorAll('input')].map(input => input.value)).toEqual(['10.00', '2.00', '20.00']);
		expect(flags.querySelector('[data-testid="boolean-picker-root"]')!.getAttribute('data-size')).toBe('xs');
		expect(flags.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true);
	});
});
