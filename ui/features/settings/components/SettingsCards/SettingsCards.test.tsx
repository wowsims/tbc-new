import { Tabs } from '@base-ui/react/tabs';
import i18n from '@i18n/config';
import { settingsCardViews } from '@testing/storybook/fixtures/settings-cards';
import { render, screen, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { SettingsCards } from './SettingsCards';

beforeAll(() => void i18n.addResourceBundle('en', 'translation', english, true, true));
afterAll(() => void i18n.removeResourceBundle('en', 'translation'));

const tab = (name: RegExp) => screen.getByRole('tab', { name });

describe('SettingsCards', () => {
	it('counts the icons that do not fit the row', () => {
		// Room for five icons of 21px without a gap; the count takes one of the places.
		vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(110);
		vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(21);
		const [icon] = settingsCardViews()[0].icons;
		render(
			<Tabs.Root defaultValue="character">
				<SettingsCards
					cards={settingsCardViews({ character: { icons: Array(5).fill(icon) }, consumables: { icons: Array(6).fill(icon) }, buffs: { icons: [] } })}
				/>
			</Tabs.Root>,
		);

		expect(within(tab(/Consumables/)).getByText('+2')).toBeDefined();
		expect(within(tab(/Character/)).queryByText(/^\+/)).toBeNull();
	});
});
