import { Spec } from '@generated/proto/common';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { SimHostObject } from './individual_sim_ui';
import { SimTabsSection } from './SimTabsSection';

vi.mock('./tabs/GearTabBody', () => ({ GearTabBody: () => null }));
vi.mock('./tabs/SettingsTabBody', () => ({ SettingsTabBody: () => null }));
vi.mock('./tabs/TalentsTabBody', () => ({ TalentsTabBody: () => null }));
vi.mock('./tabs/RotationTabPane', () => ({ RotationTabPane: () => null }));
vi.mock('./tabs/BulkTabBody', () => ({ BulkTabBody: () => null }));
vi.mock('./tabs/UpgradesTabBody', () => ({ UpgradesTabBody: () => null }));
vi.mock('@features/results/components/DetailedResults', () => ({ DetailedResults: () => null }));

const tabIdsOn = (spec: Spec) => {
	const host = {
		simTabContentsContainer: document.createElement('main'),
		simDisabled: false,
		player: { getSpec: () => spec },
	} as unknown as SimHostObject<Spec>;
	render(<SimTabsSection host={host} />);
	return within(screen.getByTestId('sim-tabs'))
		.getAllByRole('tab')
		.map(tab => tab.dataset.testid);
};

describe('SimTabsSection', () => {
	it.each([
		['bear druid', Spec.SpecFeralBearDruid],
		['protection paladin', Spec.SpecProtectionPaladin],
		['protection warrior', Spec.SpecProtectionWarrior],
	])('has no Upgrades tab on the %s page, which the tab does not rank', (_, spec) => {
		const ids = tabIdsOn(spec);
		expect(ids).toContain('bulk-tab');
		expect(ids).not.toContain('upgrades-tab');
	});

	it.each([
		['balance druid', Spec.SpecBalanceDruid],
		['feral druid', Spec.SpecFeralCatDruid],
		['hunter', Spec.SpecHunter],
		['mage', Spec.SpecMage],
		['retribution paladin', Spec.SpecRetributionPaladin],
		['shadow priest', Spec.SpecDpsPriest],
		['rogue', Spec.SpecRogue],
		['elemental shaman', Spec.SpecElementalShaman],
		['enhancement shaman', Spec.SpecEnhancementShaman],
		['warlock', Spec.SpecWarlock],
		['dps warrior', Spec.SpecDpsWarrior],
	])('has the Upgrades tab after Batch on the %s page', (_, spec) => {
		expect(tabIdsOn(spec).slice(-2)).toEqual(['bulk-tab', 'upgrades-tab']);
	});
});
