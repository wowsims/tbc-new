import { comparisonOperatorFieldConfig } from '@features/apl/model/field_descriptors';
import { type EnumTable, resolveField } from '@features/apl/model/field_specs';
import { ConnectedChoiceField } from '@features/inputs/components/ConnectedChoiceField';
import type { ChoiceFieldConfig } from '@features/inputs/configs';
import type { InputConfig } from '@features/inputs/input';
import type { Player } from '@sim/player/player';
import { FakeSource } from '@testing/inputs';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EnumField } from './EnumField';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

type Source = FakeSource<number>;

// The comparison operator field as the APL resolves it: a proto enum table with a default label.
const spec = resolveField(comparisonOperatorFieldConfig('op'));
const table = (spec as { table: EnumTable }).table;

const binding = <C,>(id: string) =>
	({
		id,
		storeSubscribe: (source: Source) => source.subscribe,
		getValue: (source: Source) => source.value,
		setValue: (source: Source, next: number) => source.set(next),
	}) as unknown as C;

// The same enum as a settings input lists it: `{ name, value }` rows under `values`.
const settingsConfig: ChoiceFieldConfig<Source> = {
	...binding<ChoiceFieldConfig<Source>>('settings-op'),
	label: 'Operator',
	values: table.options.map(option => ({ name: option.label, value: option.value })),
};

const mount = (value: number) => {
	const apl = new FakeSource(value);
	const settings = new FakeSource(value);
	render(
		<>
			<EnumField player={apl as unknown as Player<any>} config={binding<InputConfig<Player<any>, number> & { id: string }>('apl-op')} table={table} />
			<ConnectedChoiceField modObject={settings} config={settingsConfig} />
		</>,
	);
	return { apl, settings, aplTrigger: document.getElementById('apl-op')!, settingsTrigger: document.getElementById('settings-op')! };
};

const openList = async (trigger: HTMLElement) => {
	await userEvent.click(trigger);
	return within(screen.getByRole('listbox')).getAllByRole('option');
};

describe('EnumField and a settings enum', () => {
	it('select nothing and write nothing for a stored value outside the enum; the APL field names the default, the settings select shows its first row', async () => {
		const { apl, settings, aplTrigger, settingsTrigger } = mount(99);

		expect(aplTrigger.textContent).toBe(table.defaultLabel);
		expect(settingsTrigger.textContent).toBe(table.options[0].label);
		for (const trigger of [aplTrigger, settingsTrigger]) {
			const rows = await openList(trigger);
			expect(rows.every(row => row.getAttribute('aria-selected') === 'false')).toBe(true);
			await userEvent.keyboard('{Escape}');
		}
		expect([apl.value, settings.value]).toEqual([99, 99]);
	});
});
