import { Class, PseudoStat, Stat } from '@generated/proto/common';
import { Stats, UnitStat } from '@sim/proto/stats';
import { makeRangedWeapon, makeStatAttribution, showStat } from '@testing/storybook/fixtures/character-stats';
import { fireEvent, render, screen } from '@testing-library/react';
import { Table } from '@ui-kit/Table';
import { describe, expect, it } from 'vitest';

import { StatRowView, type StatRowViewProps } from './StatRow';
const RANGED_HASTE = UnitStat.fromPseudoStat(PseudoStat.PseudoStatRangedHastePercent);
const STRENGTH = UnitStat.fromStat(Stat.StatStrength);

const renderRow = (props: Partial<StatRowViewProps>) =>
	render(
		<Table>
			<tbody>
				<StatRowView
					displayStat={{ stat: STRENGTH }}
					playerClass={Class.ClassWarrior}
					bonusStats={new Stats()}
					attribution={makeStatAttribution()}
					show={showStat}
					rangedWeapon={null}
					dualWielding={false}
					{...props}
				/>
			</tbody>
		</Table>,
	);

describe('StatRowView', () => {
	it("adds the effective weapon speed to a hunter's ranged haste breakdown", async () => {
		const { container } = renderRow({ displayStat: { stat: RANGED_HASTE }, playerClass: Class.ClassHunter, rangedWeapon: makeRangedWeapon() });
		fireEvent.mouseEnter(container.querySelector('[data-testid="stat-value-link"]')!);
		expect(await screen.findByText(`${(2.9 / 1.15).toFixed(2)}s`)).toBeTruthy();
	});
});
