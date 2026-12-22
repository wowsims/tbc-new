import { Encounter as EncounterProto, MobType, Target } from '@generated/proto/common';
import { translateMobType } from '@i18n/localization';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { EncounterCard } from './EncounterCard';

const renderCard = (encounter: Partial<EncounterProto>) => {
	render(<EncounterCard name="Saved" encounter={EncounterProto.create(encounter)} />);
	return screen.getByTestId('encounter-card').textContent!;
};

describe('EncounterCard', () => {
	it("lists a boss with its level, mob type and the target's flags", () => {
		const text = renderCard({
			duration: 180,
			targets: [Target.create({ name: 'Prince Malchezaar', level: 73, tankIndex: -1, mobType: MobType.MobTypeDemon, canCrush: true })],
		});

		expect(screen.getByRole('table').textContent).toContain('Prince Malchezaar73');
		expect(text).toContain(translateMobType(MobType.MobTypeDemon));
		expect(text).toContain('settings_tab.encounter.card.flags.can_crush');
		expect(text).not.toContain('settings_tab.encounter.card.flags.parry_haste');
	});

	it('lists a target dummy with no flags', () => {
		const text = renderCard({ duration: 180, targets: [Target.create({ name: 'Target Dummy', level: 70, tankIndex: -1 })] });

		expect(screen.getByRole('table').textContent).toContain('Target Dummy70');
		expect(text).not.toContain('settings_tab.encounter.card.flags');
	});

	it('draws no target table for an encounter with no target', () => {
		renderCard({ duration: 180 });

		expect(screen.queryByRole('table')).toBeNull();
	});
});
