import { PlayerStats } from '@generated/proto/api';
import { MobType, Target } from '@generated/proto/common';
import i18n from '@i18n/config';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Encounter } from '@sim/raid/encounter';
import type { Sim } from '@sim/sim';
import { createSimStore, PLAYER_FIELDS, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { fakeHost } from '@testing/sim/fake_host';
import { VERSUS_BONUSES } from '@testing/storybook/fixtures/character-stats';
import { fireEvent, render, screen } from '@testing-library/react';
import { Accordion } from '@ui-kit/Accordion';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { VersusBonuses, VersusBonusesView, type VersusBonusSet } from './VersusBonuses';

// A source resolves its name and icon from the database; the id's own string stands in for both here.
vi.mock('@sim/hooks/useActionId', () => ({
	useActionId: (actionId: { toString: () => string } | undefined) => ({ iconUrl: `icon:${actionId}`, name: String(actionId), href: '', ready: true }),
}));

const renderView = (bonuses: VersusBonusSet, targets: Array<Target>) => render(<VersusBonusesView bonuses={bonuses} targets={targets} onToggle={() => {}} />);

const groups = (view: ReturnType<typeof renderView>) =>
	Array.from(view.container.querySelectorAll<HTMLElement>('[data-testid="character-stats-versus-group"]')).map(group => {
		const [heading, ...lines] = Array.from(group.querySelectorAll('tr'));
		return {
			heading: heading.textContent,
			state: group.dataset.state,
			lines: lines.map(line => Array.from(line.querySelectorAll('.ui-character-stats-label, .ui-character-stats-value')).map(cell => cell.textContent)),
		};
	});

describe('VersusBonusesView', () => {
	beforeAll(() => i18n.addResourceBundle('en', 'translation', english, true, true));
	afterAll(() => i18n.removeResourceBundle('en', 'translation'));

	it('lists a group per mob type with its sources, the inactive ones behind a toggle', () => {
		const view = renderView(VERSUS_BONUSES, [Target.create({ mobType: MobType.MobTypeUndead })]);

		expect(groups(view)).toEqual([
			{
				heading: 'UndeadAll targets',
				state: 'on',
				lines: [
					['item-23206', '+150 Attack Power'],
					['spell-20337', '×1.03 damage'],
				],
			},
		]);

		fireEvent.click(view.getByTestId('character-stats-versus-inactive'));
		expect(groups(view)[1]).toEqual({
			heading: 'DemonNo target',
			state: 'off',
			lines: [
				['item-23206', '+150 Attack Power'],
				['spell-13915', 'Procs only against these'],
			],
		});
	});

	it('marks a group some of the targets match as partial', () => {
		const view = renderView(VERSUS_BONUSES, [Target.create({ mobType: MobType.MobTypeUndead }), Target.create({ mobType: MobType.MobTypeDemon })]);

		expect(groups(view).map(({ heading, state }) => [heading, state])).toEqual([
			['Demon1/2 targets', 'partial'],
			['Undead1/2 targets', 'partial'],
		]);
	});
});

// The section open in its accordion, on a sim host whose encounter holds the targets.
const mountSheet = (targets: Array<Target>) => {
	const store = createSimStore();
	const sim = { store } as { store: typeof store; encounter: Encounter };
	sim.encounter = new Encounter(sim as unknown as Sim);
	sim.encounter.setTargets(targets);
	seedKeyed(store, 'players', 0, { currentStats: PlayerStats.create(VERSUS_BONUSES), v: zeroVersions(PLAYER_FIELDS) } as never);
	render(
		<SimHostProvider host={fakeHost({ sim, player: { sim, storeKey: 0 } })}>
			<Accordion value={['versus']} onValueChange={() => {}}>
				<VersusBonuses />
			</Accordion>
		</SimHostProvider>,
	);
	return sim.encounter;
};

const pill = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}:`) });
const inactiveHeader = () => screen.queryByRole('button', { expanded: true, name: /^Inactive/ });
// Whether the pill's group sits below the inactive toggle, in the inactive half.
const inInactiveHalf = (element: HTMLElement) =>
	Boolean(screen.getByTestId('character-stats-versus-inactive').compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('VersusBonuses', () => {
	beforeAll(() => i18n.addResourceBundle('en', 'translation', english, true, true));
	afterAll(() => i18n.removeResourceBundle('en', 'translation'));

	it("toggles a group's mob type on every target from its state pill, which stays in view and keeps the focus", () => {
		const encounter = mountSheet([Target.create({ mobType: MobType.MobTypeUndead })]);
		const undead = pill('Undead');
		expect(undead.getAttribute('aria-pressed')).toBe('true');
		expect(undead.getAttribute('aria-description')).toBe('Click to clear Undead');

		// A key press is a click with no detail.
		undead.focus();
		fireEvent.click(undead, { detail: 0 });
		expect(encounter.getTargets()[0].mobType).toBe(MobType.MobTypeUnknown);
		expect(document.activeElement).toBe(undead);
		expect(undead.getAttribute('aria-pressed')).toBe('false');
		expect(inInactiveHalf(undead)).toBe(true);
		expect(inactiveHeader()).not.toBeNull();

		fireEvent.click(undead, { detail: 0 });
		expect(encounter.getTargets()[0].mobType).toBe(MobType.MobTypeUndead);
		expect(document.activeElement).toBe(undead);
	});

	it('sets a partly matched mob type on every target', () => {
		const encounter = mountSheet([Target.create({ mobType: MobType.MobTypeUndead }), Target.create({ mobType: MobType.MobTypeDemon })]);
		expect(pill('Demon').getAttribute('aria-pressed')).toBe('mixed');

		fireEvent.click(pill('Demon'), { detail: 0 });
		expect(encounter.getTargets().map(({ mobType }) => mobType)).toEqual([MobType.MobTypeDemon, MobType.MobTypeDemon]);
	});

	it('moves a clicked group between the halves once the pointer leaves the table, not when it moves to another group', () => {
		mountSheet([Target.create({ mobType: MobType.MobTypeUndead })]);
		const undead = pill('Undead');

		fireEvent.click(undead, { detail: 1 });
		expect(undead.getAttribute('aria-pressed')).toBe('false');
		expect(inInactiveHalf(undead)).toBe(false);

		// Leaving one group for another inside the table fires no mouseleave on the table.
		fireEvent.mouseLeave(undead.closest('tbody')!, { relatedTarget: screen.getByTestId('character-stats-versus-inactive') });
		expect(inInactiveHalf(undead)).toBe(false);

		fireEvent.mouseLeave(screen.getByRole('table'));
		expect(inInactiveHalf(undead)).toBe(true);
		expect(inactiveHeader()).not.toBeNull();
		expect(undead.isConnected).toBe(true);
	});
});
