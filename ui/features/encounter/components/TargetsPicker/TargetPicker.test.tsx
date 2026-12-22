import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TargetPickerView } from './TargetPicker';

describe('TargetPickerView', () => {
	it('leaves the Attacks group out without threat fields', () => {
		const { getAllByTestId } = render(
			<TargetPickerView
				identity={<span>npc</span>}
				identityFlags={<span>bleed</span>}
				defenses={<span>armor</span>}
				resistances={<span>fire</span>}
				attackFlags={<span>parry</span>}
			/>,
		);

		expect(getAllByTestId('target-picker-section')).toHaveLength(2);
	});
});
