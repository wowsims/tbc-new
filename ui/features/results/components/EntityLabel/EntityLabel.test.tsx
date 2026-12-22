import i18n from '@i18n/config';
import type { Entity } from '@sim/proto/combat_log';
import { render } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { EntityLabel } from './EntityLabel';

const entity = (extra: Partial<Entity>) => ({ name: 'Warrior', ownerName: '', index: 0, isTarget: false, isPet: false, ...extra }) as Entity;

describe('EntityLabel', () => {
	beforeAll(() => i18n.addResourceBundle('en', 'translation', english, true, true));
	afterAll(() => i18n.removeResourceBundle('en', 'translation'));

	// A pet's bracket carries its owner, and the pet's own name sits outside it unstyled.
	it('brackets a pet under its owner and trails its own name', () => {
		const { container } = render(<EntityLabel entity={entity({ name: 'Greater Fire Elemental', ownerName: 'Shaman', index: 1, isPet: true })} />);

		expect(container.textContent).toBe('[Shaman 2] - Greater Fire Elemental');
		expect(container.querySelector('span')!.textContent).toBe('[Shaman 2]');
	});

	it('numbers a player from one, and names a target by number rather than by name', () => {
		expect(render(<EntityLabel entity={entity({ name: 'Warrior', index: 2 })} />).container.textContent).toBe('[Warrior 3]');
		expect(render(<EntityLabel entity={entity({ name: 'Boss', index: 0, isTarget: true })} />).container.textContent).toBe('[Target 1]');
	});
});
