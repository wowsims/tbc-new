import i18n from '@i18n/config';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import { LinkImportPrompt } from '@sim/state/link_import_prompt';
import { renderWithHost } from '@testing/react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { LinkImportDialog } from './LinkImportDialog';

const { Gear, Talents, Rotation, Miscellaneous, External, UISettings } = SimSettingCategories;

const mount = (categories: SimSettingCategories[]) => {
	const prompt = new LinkImportPrompt();
	const resolve = vi.fn();
	renderWithHost(<LinkImportDialog prompt={prompt} />, { rootElem: document.body });
	act(() => prompt.offer({ categories, resolve }));
	return { prompt, resolve };
};

// The unit tests load no locale files, so a label is the key its text would come from.
const GEAR = i18n.t('export.categories.gear.label');
const TALENTS = i18n.t('export.categories.talents.label');
const ROTATION = i18n.t('export.categories.rotation.label');
const EXTERNAL = i18n.t('export.categories.external.label');
const MISCELLANEOUS = i18n.t('export.categories.miscellaneous.label');
const UI_SETTINGS = i18n.t('export.categories.ui_settings.label');
const IMPORT = i18n.t('import.link.import_button');
const CANCEL = i18n.t('import.link.cancel_button');

const checkbox = (label: string) => screen.getByRole('checkbox', { name: label });

describe('LinkImportDialog', () => {
	it('shows a checkbox only for each offered category, all ticked', () => {
		mount([Gear, Rotation]);

		expect(screen.getAllByRole('checkbox')).toHaveLength(2);
		expect(checkbox(GEAR).getAttribute('aria-checked')).toBe('true');
		expect(checkbox(ROTATION).getAttribute('aria-checked')).toBe('true');
		expect(screen.queryByRole('checkbox', { name: TALENTS })).toBeNull();
	});

	it('opens with the focus on its description, outside the tab order', async () => {
		mount([Gear]);

		await waitFor(() => expect(document.activeElement?.textContent).toBe('import.link.description'));
		expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
	});

	it('imports the ticked categories', () => {
		const { resolve } = mount([Gear, Rotation]);

		fireEvent.click(checkbox(GEAR));
		fireEvent.click(screen.getByRole('button', { name: IMPORT }));

		expect(resolve).toHaveBeenCalledOnce();
		expect(resolve).toHaveBeenCalledWith([Rotation]);
	});

	it('imports in the order of the offer, not of the boxes', () => {
		const { resolve } = mount([Miscellaneous, External]);

		fireEvent.click(screen.getByRole('button', { name: IMPORT }));

		expect(resolve).toHaveBeenCalledExactlyOnceWith([Miscellaneous, External]);
	});

	it('cancels on the cancel button and on Escape', () => {
		const cancelled = mount([Gear, Talents]);
		fireEvent.click(screen.getByRole('button', { name: CANCEL }));
		expect(cancelled.resolve).toHaveBeenCalledExactlyOnceWith(null);
		act(() => cancelled.prompt.clear());

		const escaped = mount([Gear]);
		fireEvent.keyDown(screen.getAllByRole('dialog').at(-1)!, { key: 'Escape' });
		expect(escaped.resolve).toHaveBeenCalledExactlyOnceWith(null);
	});

	it('disables Import with nothing ticked', () => {
		mount([Gear]);

		fireEvent.click(checkbox(GEAR));

		expect((screen.getByRole('button', { name: IMPORT }) as HTMLButtonElement).disabled).toBe(true);
	});

	it('starts from all ticked again on a new offer', () => {
		const { prompt } = mount([Gear, Rotation]);
		fireEvent.click(checkbox(GEAR));
		expect(checkbox(GEAR).getAttribute('aria-checked')).toBe('false');

		act(() => prompt.offer({ categories: [Gear, Rotation], resolve: vi.fn() }));

		expect(checkbox(GEAR).getAttribute('aria-checked')).toBe('true');
	});

	it("keeps the answered offer's checkboxes while it closes", () => {
		const { prompt } = mount([Gear, Rotation]);

		act(() => prompt.clear());

		expect(screen.getAllByRole('checkbox')).toHaveLength(2);
	});

	it("lists the categories in the exporter's order, the UI settings last", () => {
		mount([Gear, Miscellaneous, External, UISettings]);

		const boxes = screen.getAllByRole('checkbox');
		expect([GEAR, EXTERNAL, MISCELLANEOUS, UI_SETTINGS].map(label => boxes.indexOf(checkbox(label)))).toEqual([0, 1, 2, 3]);
	});

	it('labels the UI settings category', () => {
		mount([Gear, UISettings]);

		expect(checkbox(GEAR).getAttribute('aria-checked')).toBe('true');
		expect(checkbox(UI_SETTINGS).getAttribute('aria-checked')).toBe('true');
	});
});
