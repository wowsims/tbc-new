import { Encounter as EncounterProto, InputType, PresetEncounter, PresetTarget, Target as TargetProto, TargetInput } from '@generated/proto/common';
import { renderWithHost } from '@testing/react';
import { displayMetricsSim } from '@testing/sim/fake_host';
import { hoverUntil } from '@testing/tooltip';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdvancedEncounterModal } from '../AdvancedEncounterModal';
import { EncounterPicker } from './EncounterPicker';

vi.mock('@sim/state/subscriptions', async () => (await import('@testing/sim/subscriptions')).mockSubscriptions());
vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));
const trackEvent = vi.hoisted(() => vi.fn());
vi.mock('../../../../tracking/utils', () => ({ trackEvent }));
vi.mock('../TargetsPicker', async importOriginal => ({ ...(await importOriginal<typeof import('../TargetsPicker')>()), TargetsPicker: () => null }));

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
	it.each([
		['the Encounter panel', 'encounter-preset-encouter', () => <EncounterPicker showExecuteProportion={false} />],
		['the Advanced dialog', 'aem-encounter-picker', () => <AdvancedEncounterModal open onOpenChange={() => {}} />],
	])('shows the card for a hovered preset in %s, without touching the encounter', async (_, testId, ui) => {
		renderWithHost(ui(), parts());
		const before = EncounterProto.clone(encounter.toProto());
		const options = await openPresetField(testId);

		await hoverUntil(options[1], () => screen.getByTestId('encounter-card'));

		const card = screen.getByTestId('encounter-card');
		expect(card.textContent).toContain('Raid/Council');
		expect(card.textContent).toContain('Illidari Council');
		expect(card.textContent).toContain('4:00');
		expect(EncounterProto.equals(encounter.toProto(), before)).toBe(true);
		expect(encounter.applyPreset).not.toHaveBeenCalled();
	});

	it('shows no card for Custom', async () => {
		renderWithHost(<EncounterPicker showExecuteProportion={false} />, parts());
		const options = await openPresetField('encounter-preset-encouter');

		await hoverUntil(options[1], () => screen.getByTestId('encounter-card'));

		await hoverUntil(options[0], () => expect(screen.queryByTestId('encounter-card')).toBeNull());
	});
});

describe('the Targets group', () => {
	it('is left out while the allies field is hidden and nothing else fills it', () => {
		const { sim, player } = parts();
		renderWithHost(<EncounterPicker showExecuteProportion={false} />, {
			sim: { ...sim, getShowDamageMetrics: () => false },
			player: { ...player, canEnableTargetDummies: () => true },
		});
		expect(screen.queryByTestId('encounter-targets')).toBeNull();
	});
});

describe('encounter options', () => {
	it('leaves the group out while the target declares no input', () => {
		renderWithHost(<EncounterPicker showExecuteProportion={false} />, parts());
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
		renderWithHost(<EncounterPicker showExecuteProportion={false} />, parts());

		const [heading, grid, flags] = [...screen.getByTestId('encounter-options').children];
		expect(heading.textContent).toBe('settings_tab.encounter.groups.target_options');
		expect([...grid.querySelectorAll('input')].map(input => input.value)).toEqual(['10.00', '2.00', '20.00']);
		expect(flags.querySelector('[data-testid="boolean-picker-root"]')!.getAttribute('data-size')).toBe('xs');
		expect(flags.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true);
	});
});
