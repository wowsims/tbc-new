import { MobTypeBonus, MobTypeBonusSource, VersusEffect, VersusEffectKind } from '@generated/proto/api';
import { ActionID, MobType, Stat, Target } from '@generated/proto/common';
import i18n from '@i18n/config';
import { fireEvent, render } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { VersusBonusesView, type VersusBonusSet } from './VersusBonuses';

// A source resolves its name and icon from the database; the id's own string stands in for both here.
vi.mock('@ui-kit/hooks/useActionId', () => ({
	useActionId: (actionId: { toString: () => string } | undefined) => ({ iconUrl: `icon:${actionId}`, name: String(actionId), href: '', ready: true }),
}));

const item = (itemId: number) => ActionID.create({ rawId: { oneofKind: 'itemId', itemId } });
const spell = (spellId: number) => ActionID.create({ rawId: { oneofKind: 'spellId', spellId } });

// Mark of the Champion's item stats, Crusade's damage multiplier and Demonslaying's proc-only note.
const BONUSES: VersusBonusSet = {
	mobTypeBonuses: [
		MobTypeBonus.create({
			mobType: MobType.MobTypeDemon,
			sources: [
				MobTypeBonusSource.create({ actionId: item(23206), stats: { [Stat.StatAttackPower]: 150 }, damageMultiplier: 1, critDamageMultiplier: 1 }),
			],
		}),
		MobTypeBonus.create({
			mobType: MobType.MobTypeUndead,
			sources: [
				MobTypeBonusSource.create({ actionId: item(23206), stats: { [Stat.StatAttackPower]: 150 }, damageMultiplier: 1, critDamageMultiplier: 1 }),
				MobTypeBonusSource.create({ actionId: spell(20337), damageMultiplier: 1.03, critDamageMultiplier: 1 }),
			],
		}),
	],
	versusEffects: [VersusEffect.create({ source: spell(13915), mobTypes: [MobType.MobTypeDemon], kind: VersusEffectKind.VersusEffectKindProcOnly })],
};

const renderView = (bonuses: VersusBonusSet, targets: Array<Target>) =>
	render(
		<table>
			<VersusBonusesView bonuses={bonuses} targets={targets} />
		</table>,
	);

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
		const view = renderView(BONUSES, [Target.create({ mobType: MobType.MobTypeUndead })]);

		expect(view.getByTestId('character-stats-group-versus').textContent).toBe('Versus bonuses');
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
		const view = renderView(BONUSES, [Target.create({ mobType: MobType.MobTypeUndead }), Target.create({ mobType: MobType.MobTypeDemon })]);

		expect(groups(view).map(({ heading, state }) => [heading, state])).toEqual([
			['Demon1/2 targets', 'partial'],
			['Undead1/2 targets', 'partial'],
		]);
	});

	it('renders nothing for a character with no versus bonus, or stats the sim has not sent yet', () => {
		expect(renderView({}, []).container.querySelector('tbody')).toBeNull();
		expect(renderView({ mobTypeBonuses: [], versusEffects: [] }, []).container.querySelector('tbody')).toBeNull();
	});
});
