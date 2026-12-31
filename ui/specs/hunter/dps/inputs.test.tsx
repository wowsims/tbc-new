import { readFileSync } from 'node:fs';

import type { IconInputConfig } from '@features/inputs/icon_inputs';
import { IconInputRows } from '@features/settings/components/OptionRows/IconInputRows';
import { Spec } from '@generated/proto/common';
import { HunterOptions, HunterOptions_PetType, HunterOptions_QuiverBonus } from '@generated/proto/hunter';
import i18n from '@i18n/config';
import type { Player } from '@sim/player/player';
import { renderWithHost } from '@testing/react';
import { fillNames } from '@testing/sim/hooks';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { PetTypeInput, QuiverInput } from './inputs';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

beforeAll(() => {
	serveDatabase();
	i18n.addResourceBundle('en', 'translation', JSON.parse(readFileSync('assets/locales/en/translation.json', 'utf8')), true, true);
});

describe("the hunter's choices on the Settings tab", () => {
	it.each([
		['Pet Type', PetTypeInput, 'Wind Serpent'],
		['Quiver', QuiverInput, '15%'],
	])("lists the %s choices by the hunter's own text for them", async (label, makeInput, choice) => {
		const { player, host } = await makeIndividualSim({ spec: Spec.SpecHunter });
		player.setClassOptions(HunterOptions.create({ petType: HunterOptions_PetType.Cat, quiverBonus: HunterOptions_QuiverBonus.Speed14 }));
		fillNames();
		renderWithHost(<IconInputRows player={player} inputs={[makeInput() as IconInputConfig<Player<any>, any>]} />, host);

		await userEvent.click(await screen.findByRole('combobox', { name: label }));
		expect(await screen.findByRole('option', { name: choice })).toBeTruthy();
	});
});
