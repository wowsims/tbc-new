import { EquipmentSpec } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { createSimStore } from '@sim/state/sim_store';
import { fakeHost } from '@testing/sim/fake_host';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));
vi.mock('@sim/state/subscriptions', async () => (await import('@testing/sim/subscriptions')).mockSubscriptions());
vi.mock('@sim/hooks/useSimReady', () => ({ useSimReady: () => true }));
vi.mock('../preset_build_state', () => ({ isBuildActive: () => false }));

const { GearPresets } = await import('./GearPresets');

describe('GearPresets', () => {
	it('hides grouped build presets while keeping gear presets visible', () => {
		const preset = (name: string) => ({ name, group: 'Fury', gear: EquipmentSpec.create() });
		const host = fakeHost({
			player: { getGear: () => ({ asSpec: () => EquipmentSpec.create() }), getBonusStats: () => ({ toProto: () => undefined }) },
			sim: { store: createSimStore(), db: { lookupEquipmentSpec: (spec: EquipmentSpec) => ({ asSpec: () => spec }) } },
			individualConfig: { presets: { gear: [preset('Gear')], builds: [preset('Build')] } },
			getStorageKey: (part: string) => `spec${part}`,
			getSavedGearStorageKey: () => 'specsavedGearSets',
		});
		render(
			<SimHostProvider host={host}>
				<GearPresets />
			</SimHostProvider>,
		);
		expect(screen.queryByText('Build')).not.toBeNull();

		fireEvent.click(screen.getByRole('button', { name: 'gear_tab.preset_configurations.title' }));

		expect(screen.queryByText('Build')).toBeNull();
		expect(screen.queryByText('Gear')).not.toBeNull();
	});
});
