import { ConnectedBooleanPicker } from '@features/inputs/components/ConnectedBooleanPicker';
import { ConnectedNumberField } from '@features/inputs/components/ConnectedTextField';
import { PartyBuffs, TristateEffect } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { fakeHost } from '@testing/sim/fake_host';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
	AbsorbFrac,
	BurstWindow,
	ChannelClipDelay,
	ChannelClipDelayMax,
	clampRangeMax,
	DistanceFromTarget,
	ExposeWeaknessHunterAgility,
	ExposeWeaknessUptime,
	HealingCadence,
	HealingCadenceVariation,
	HpPercentForDefensives,
	IncomingHps,
	InFrontOfTarget,
	InputDelay,
	InputDelayMax,
	InspirationUptime,
	IsbUptime,
	splitOtherInputs,
	TankAssignment,
	TotemTwisting,
} from './other_inputs';

const source = vi.hoisted(() => {
	const listeners = new Set<() => void>();
	return {
		subscribe: (onChange: () => void) => {
			listeners.add(onChange);
			return () => listeners.delete(onChange);
		},
		notify: () => listeners.forEach(listener => listener()),
		clear: () => listeners.clear(),
	};
});

vi.mock('@sim/state/subscriptions', async () => (await import('@testing/sim/subscriptions')).mockSubscriptions(source.subscribe));
vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

let distance = 0;

const mount = () => {
	const player = {
		getDistanceFromTarget: () => distance,
		setDistanceFromTarget: (value: number) => {
			distance = value;
			source.notify();
		},
	} as any;
	render(
		<SimHostProvider host={fakeHost({ player })}>
			<ConnectedNumberField modObject={player} config={DistanceFromTarget} />
		</SimHostProvider>,
	);
};

const input = () => screen.getByRole('textbox') as HTMLInputElement;

const commit = (text: string) => {
	fireEvent.input(input(), { target: { value: text } });
	fireEvent.change(input());
};

beforeEach(() => {
	source.clear();
	distance = 20;
});

describe('DistanceFromTarget', () => {
	it('keeps the decimals the user typed', () => {
		mount();
		expect(input().value).toBe('20.00');

		commit('5.5');
		expect(distance).toBe(5.5);
		expect(input().value).toBe('5.50');
	});

	// A negative distance is accepted by the sim and then persisted into saved settings and share
	// links, so the picker is what has to reject it.
	it('drops the sign on a negative distance', () => {
		mount();

		commit('-5');
		expect(distance).toBe(5);
	});
});

describe('range tops', () => {
	it('keeps 0, which means a fixed value', () => {
		expect(clampRangeMax(0, 150)).toBe(0);
	});

	it('lifts a top below its base to the base', () => {
		expect(clampRangeMax(100, 150)).toBe(150);
	});

	it('keeps a top at or above its base', () => {
		expect(clampRangeMax(150, 150)).toBe(150);
		expect(clampRangeMax(350, 150)).toBe(350);
	});

	it.each([
		['Input Delay', InputDelayMax, 'getReactionTime', 'setReactionTimeMax'],
		['Channel Clip Delay', ChannelClipDelayMax, 'getChannelClipDelay', 'setChannelClipDelayMax'],
	] as const)('the %s top is lifted to the base on set', (_name, config, getBase, setMax) => {
		const player = { [getBase]: () => 150, [setMax]: vi.fn() } as any;

		config.setValue(player, 100);
		config.setValue(player, 0);
		config.setValue(player, 300);

		expect(player[setMax].mock.calls).toEqual([[150], [0], [300]]);
	});

	// The store does not ring for a write that leaves the top where it was, so a second top below the base, lifted
	// to the same base again, is never notified: the field still has to show the stored top, not what was typed.
	it.each([
		['Input Delay', InputDelayMax, 'getReactionTime', 'getReactionTimeMax', 'setReactionTimeMax'],
		['Channel Clip Delay', ChannelClipDelayMax, 'getChannelClipDelay', 'getChannelClipDelayMax', 'setChannelClipDelayMax'],
	] as const)('the %s top field shows the stored top after each lift', (_name, config, getBase, getMax, setMax) => {
		let max = 350;
		const player = {
			[getBase]: () => 150,
			[getMax]: () => max,
			[setMax]: (value: number) => {
				if (value === max) return;
				max = value;
				source.notify();
			},
		} as any;
		render(
			<SimHostProvider host={fakeHost({ player })}>
				<ConnectedNumberField modObject={player} config={config} />
			</SimHostProvider>,
		);

		commit('100');
		expect(max).toBe(150);
		expect(input().value).toBe('150');

		commit('40');
		expect(max).toBe(150);
		expect(input().value).toBe('150');
	});
});

describe('range bases', () => {
	it.each([
		['Input Delay', InputDelay, 'ReactionTime'],
		['Channel Clip Delay', ChannelClipDelay, 'ChannelClipDelay'],
	] as const)('the %s base raises the top when set above it', (_name, config, field) => {
		const state = { min: 150, max: 350 };
		const player = {
			[`set${field}`]: (v: number) => (state.min = v),
			[`get${field}Max`]: () => state.max,
			[`set${field}Max`]: (v: number) => (state.max = v),
		} as any;

		config.setValue(player, 400);

		expect(state).toEqual({ min: 400, max: 400 });
	});

	it.each([
		['Input Delay', InputDelay, 'ReactionTime'],
		['Channel Clip Delay', ChannelClipDelay, 'ChannelClipDelay'],
	] as const)('the %s base leaves the top alone when set below it', (_name, config, field) => {
		const state = { min: 150, max: 350 };
		const player = {
			[`set${field}`]: (v: number) => (state.min = v),
			[`get${field}Max`]: () => state.max,
			[`set${field}Max`]: (v: number) => (state.max = v),
		} as any;

		config.setValue(player, 200);

		expect(state).toEqual({ min: 200, max: 350 });
	});
});

describe('TotemTwisting', () => {
	const { TristateEffectMissing: missing, TristateEffectRegular: regular } = TristateEffect;

	const mountToggle = (start: Partial<PartyBuffs>) => {
		let buffs = PartyBuffs.create(start);
		const party = {
			getBuffs: () => PartyBuffs.clone(buffs),
			setBuffs: (next: PartyBuffs) => {
				buffs = next;
				source.notify();
			},
		};
		const player = { getParty: () => party } as any;
		render(
			<SimHostProvider host={fakeHost({ player })}>
				<ConnectedBooleanPicker modObject={player} config={TotemTwisting} />
			</SimHostProvider>,
		);
		return { twisting: () => buffs.totemTwisting, setBuffs: party.setBuffs };
	};
	const toggle = () => screen.getByRole('checkbox');
	const isDisabled = () => toggle().getAttribute('aria-disabled') === 'true';

	it('goes on and off while the party has both totems', () => {
		const { twisting } = mountToggle({ windfuryTotem: regular, graceOfAirTotem: regular });

		fireEvent.click(toggle());
		expect(twisting()).toBe(true);
		fireEvent.click(toggle());
		expect(twisting()).toBe(false);
	});

	it.each([
		['Windfury Totem', { windfuryTotem: missing, graceOfAirTotem: regular }],
		['Grace of Air Totem', { windfuryTotem: regular, graceOfAirTotem: missing }],
	])('cannot be turned on without %s, and can still be turned off', (_totem, totems) => {
		const { twisting, setBuffs } = mountToggle(totems);
		expect(isDisabled()).toBe(true);

		act(() => setBuffs(PartyBuffs.create({ ...totems, totemTwisting: true })));
		fireEvent.click(toggle());
		expect(twisting()).toBe(false);
		expect(isDisabled()).toBe(true);
	});
});

describe('splitOtherInputs', () => {
	const ownInput = { ...DistanceFromTarget, id: 'own-input' };

	it("gives the encounter a protection warrior's tank inputs and keeps the rest, each in the spec's order", () => {
		const tankInputs = [
			TankAssignment,
			InspirationUptime,
			IncomingHps,
			HealingCadence,
			HealingCadenceVariation,
			AbsorbFrac,
			BurstWindow,
			HpPercentForDefensives,
		];
		const { other, encounter } = splitOtherInputs([ownInput, InputDelay, ...tankInputs, InFrontOfTarget]);

		expect(other).toEqual([ownInput, InputDelay, InFrontOfTarget]);
		expect(encounter).toEqual(tankInputs);
	});

	it("gives the encounter a hunter's Tank Assignment alone", () => {
		const { other, encounter } = splitOtherInputs([InputDelay, ChannelClipDelay, DistanceFromTarget, ownInput, TankAssignment]);

		expect(other).toEqual([InputDelay, ChannelClipDelay, DistanceFromTarget, ownInput]);
		expect(encounter).toEqual([TankAssignment]);
	});

	it('gives the inputs that write the party buffs or the debuffs to those sections', () => {
		const { other, partyBuffs, debuffs } = splitOtherInputs([ExposeWeaknessHunterAgility, ExposeWeaknessUptime, InputDelay, TotemTwisting, IsbUptime]);

		expect(partyBuffs).toEqual([TotemTwisting]);
		expect(debuffs).toEqual([ExposeWeaknessHunterAgility, ExposeWeaknessUptime, IsbUptime]);
		expect(other).toEqual([InputDelay]);
	});
});
