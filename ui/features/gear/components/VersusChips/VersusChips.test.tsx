import { PlayerStats, VersusEffect, VersusEffectKind } from '@generated/proto/api';
import { MobType, MobTypeStats, ScalingItemProperties, Stat, Target } from '@generated/proto/common';
import { UIItem } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Encounter } from '@sim/raid/encounter';
import type { Sim } from '@sim/sim';
import { createSimStore, PLAYER_FIELDS, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { fakeHost } from '@testing/sim/fake_host';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { VersusChips, VersusChipsView } from './VersusChips';

const hasHover = vi.hoisted(() => vi.fn(() => true));
vi.mock('../../../../shared/pointer', async importOriginal => ({ ...(await importOriginal<object>()), hasHover }));

// Mark of the Champion as db.json has it: 150 attack power against Undead and Demons.
const MARK = UIItem.create({
	id: 23206,
	mobTypes: [MobType.MobTypeDemon, MobType.MobTypeUndead],
	scalingOptions: {
		0: ScalingItemProperties.create({
			mobTypeStats: [
				MobTypeStats.create({ mobTypes: [MobType.MobTypeDemon], stats: { [Stat.StatAttackPower]: 150 } }),
				MobTypeStats.create({ mobTypes: [MobType.MobTypeUndead], stats: { [Stat.StatAttackPower]: 150 } }),
			],
		}),
	},
});

const target = (mobType: MobType) => Target.create({ mobType });

const chips = (item: UIItem, targets: Array<Target>, versusEffects: Array<VersusEffect> = []) => {
	render(<VersusChipsView item={item} targets={targets} versusEffects={versusEffects} onToggle={() => {}} />);
	return screen.queryAllByTestId('gear-versus-chip').map(chip => ({
		text: chip.textContent,
		state: chip.dataset.state,
		description: document.getElementById(chip.getAttribute('aria-describedby')!)!.textContent!.replace(/\. Click to .*$/, ''),
	}));
};

// The chips on a sim host whose encounter holds the targets.
const mountChips = (targets: Array<Target>) => {
	const store = createSimStore();
	const sim = { store } as { store: typeof store; encounter: Encounter };
	sim.encounter = new Encounter(sim as unknown as Sim);
	sim.encounter.setTargets(targets);
	seedKeyed(store, 'players', 0, { currentStats: PlayerStats.create(), v: zeroVersions(PLAYER_FIELDS) } as never);
	render(
		<SimHostProvider host={fakeHost({ sim, player: { sim, storeKey: 0 } })}>
			<VersusChips item={MARK} />
		</SimHostProvider>,
	);
	return sim.encounter;
};

// The test setup loads no locale, so the English strings are added to show the names and reasons the chips read.
describe('VersusChipsView', () => {
	beforeAll(() => i18n.addResourceBundle('en', 'translation', english, true, true));
	afterAll(() => i18n.removeResourceBundle('en', 'translation'));

	it('marks each mob type the item names as on, partial or off, with its stats and why', () => {
		expect(chips(MARK, [target(MobType.MobTypeUndead), target(MobType.MobTypeMechanical)])).toEqual([
			{ text: 'Demon', state: 'off', description: '+150 Attack Power. Inactive: targets are Undead (Target 1), Mechanical (Target 2)' },
			{ text: 'Undead 1/2', state: 'partial', description: '+150 Attack Power. Active on 1 of 2 targets' },
		]);
	});

	it('names a lone target, every target and no target', () => {
		expect(chips(MARK, [target(MobType.MobTypeUndead)]).map(chip => chip.description)).toEqual([
			'+150 Attack Power. Inactive: target is Undead',
			'+150 Attack Power. Active: target is Undead',
		]);
		document.body.innerHTML = '';
		expect(chips(MARK, [target(MobType.MobTypeDemon), target(MobType.MobTypeDemon)])[0].description).toBe('+150 Attack Power. Active on all targets (2)');
		document.body.innerHTML = '';
		expect(chips(MARK, [])[0].description).toBe('+150 Attack Power. Inactive: the encounter has no targets');
	});

	it("adds the sim's effects of the worn item, and no other item's", () => {
		const effect = (itemId: number) =>
			VersusEffect.create({
				itemId,
				mobTypes: [MobType.MobTypeUndead],
				kind: VersusEffectKind.VersusEffectKindStats,
				stats: { [Stat.StatAttackPower]: 200 },
			});
		const undead = chips(MARK, [target(MobType.MobTypeUndead)], [effect(23206), effect(1)])[1];

		expect(undead.description).toBe('+150 Attack Power. +200 Attack Power while active. Active: target is Undead');
	});

	it('shows nothing for an item that names no mob type', () => {
		expect(chips(UIItem.create({ id: 1 }), [target(MobType.MobTypeUndead)])).toEqual([]);
	});

	it('tells what a click does, after why the chip is active or not', () => {
		render(<VersusChipsView item={MARK} targets={[target(MobType.MobTypeUndead)]} versusEffects={[]} onToggle={() => {}} />);
		expect(screen.getAllByTestId('gear-versus-chip').map(chip => document.getElementById(chip.getAttribute('aria-describedby')!)!.textContent)).toEqual([
			'+150 Attack Power. Inactive: target is Undead. Click to set every target to Demon',
			'+150 Attack Power. Active: target is Undead. Click to clear Undead',
		]);
	});
});

describe('VersusChips', () => {
	beforeAll(() => i18n.addResourceBundle('en', 'translation', english, true, true));
	afterAll(() => i18n.removeResourceBundle('en', 'translation'));

	it('sets every target to its mob type on a click, and clears it on the next', () => {
		const encounter = mountChips([target(MobType.MobTypeUndead), target(MobType.MobTypeMechanical)]);
		const undead = () => screen.getAllByTestId('gear-versus-chip')[1];
		const pressed = () => [undead().textContent, undead().getAttribute('aria-pressed')];
		const mobTypes = () => encounter.getTargets().map(({ mobType }) => mobType);
		// A button, so Enter and Space click it.
		expect(undead().tagName).toBe('BUTTON');
		expect(pressed()).toEqual(['Undead 1/2', 'mixed']);

		fireEvent.click(undead());
		expect(pressed()).toEqual(['Undead', 'true']);
		expect(mobTypes()).toEqual([MobType.MobTypeUndead, MobType.MobTypeUndead]);

		fireEvent.click(undead());
		expect(pressed()).toEqual(['Undead', 'false']);
		expect(mobTypes()).toEqual([MobType.MobTypeUnknown, MobType.MobTypeUnknown]);
	});

	it('keeps the tooltip open on a click, with the new state', async () => {
		mountChips([target(MobType.MobTypeMechanical)]);
		const undead = screen.getAllByTestId('gear-versus-chip')[1];
		fireEvent.mouseEnter(undead);
		await waitFor(() => expect(screen.getByRole('tooltip').className).toContain('__show'));

		fireEvent.click(undead);
		// Longer than a closing tooltip takes to start fading.
		await act(() => new Promise(resolve => setTimeout(resolve, 100)));
		const tooltip = screen.getByRole('tooltip');
		expect(tooltip.textContent).toContain('Click to clear Undead');
		expect(tooltip.className).toContain('__show');
	});

	// TBC's tooltips open on hover alone, which a touch screen fires on the tap itself, ahead of its click.
	it('opens the tooltip on the first tap and toggles on the second where nothing hovers', async () => {
		hasHover.mockReturnValue(false);
		const encounter = mountChips([target(MobType.MobTypeMechanical)]);
		const undead = screen.getAllByTestId('gear-versus-chip')[1];

		fireEvent.mouseEnter(undead);
		fireEvent.click(undead);
		await waitFor(() => expect(screen.getByRole('tooltip').textContent).toContain('Click to set every target to Undead'));
		expect(encounter.getTargets()[0].mobType).toBe(MobType.MobTypeMechanical);

		await waitFor(() => {
			fireEvent.click(undead);
			expect(encounter.getTargets()[0].mobType).toBe(MobType.MobTypeUndead);
		});
		hasHover.mockReturnValue(true);
	});
});
