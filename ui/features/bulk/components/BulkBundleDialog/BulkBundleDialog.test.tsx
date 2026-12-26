import { BulkBuildBundle, BulkGearSetRef, BulkRotationRef, BulkTalentRef } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { CURRENT_REF } from '../../model/builds/bundles';
import type { SavedRef } from '../../model/builds/saved_refs';
import { BulkBundleDialog, type BulkBundleDialogProps } from './BulkBundleDialog';

beforeAll(() => {
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

const ref = (name: string, preset = false): SavedRef => ({ name, preset });
const MINE = ref('Mine');
const MISSING_TALENTS = ref('Arms 31/20');
const GONE_GEAR: SavedRef = { name: 'Pre-BiS', preset: true, group: 'Prot' };

const options: BulkBundleDialogProps['options'] = {
	gearSets: [
		{ ref: CURRENT_REF, label: 'Current gear' },
		{ ref: ref('Raid set'), label: 'Raid set' },
	],
	talents: [
		{ ref: CURRENT_REF, label: 'Current talents' },
		{ ref: MINE, label: 'Mine' },
	],
	rotations: [
		{ ref: CURRENT_REF, label: 'Current rotation' },
		{ ref: ref('Arms APL', true), label: 'Arms APL' },
	],
	character: [
		{ ref: CURRENT_REF, label: 'Current settings' },
		{ ref: ref('Raid night'), label: 'Raid night' },
	],
	consumables: [
		{ ref: CURRENT_REF, label: 'Current settings' },
		{ ref: ref('Cheap farm'), label: 'Cheap farm' },
	],
	buffs: [
		{ ref: CURRENT_REF, label: 'Current settings' },
		{ ref: ref('Full raid'), label: 'Full raid' },
	],
};

const bundle = (gearSet: SavedRef, talents: SavedRef) =>
	BulkBuildBundle.create({
		name: 'Orc Arms',
		checked: true,
		gearSet: BulkGearSetRef.create({ name: gearSet.name, preset: gearSet.preset, group: gearSet.group ?? '' }),
		talents: BulkTalentRef.create({ name: talents.name, preset: talents.preset }),
		rotation: BulkRotationRef.create({ name: 'Arms APL', preset: true }),
	});

const renderDialog = (props: Partial<BulkBundleDialogProps>) => {
	const onSave = vi.fn();
	render(
		<BulkBundleDialog
			open
			bundle={bundle(ref('Raid set'), MISSING_TALENTS)}
			options={options}
			takenLabels={[]}
			missing={[]}
			onSave={onSave}
			onClose={vi.fn()}
			{...props}
		/>,
	);
	return onSave;
};

const talentsMissing: BulkBundleDialogProps['missing'] = [{ part: 'talents', ref: MISSING_TALENTS, kind: 'missing', others: 2 }];

// Base UI's select picks on the press and release, not on a bare click.
const click = async (element: Element) => {
	await act(async () => {
		fireEvent.pointerDown(element, { button: 0, pointerType: 'mouse' });
		fireEvent.mouseDown(element, { button: 0 });
	});
	await act(async () => {
		fireEvent.pointerUp(element, { button: 0, pointerType: 'mouse' });
		fireEvent.mouseUp(element, { button: 0 });
		fireEvent.click(element);
	});
};

const pick = async (picker: RegExp, option: string) => {
	await click(screen.getByRole('combobox', { name: picker }));
	await click(screen.getByRole('option', { name: option }));
};

const pickMine = () => pick(/Talents/, 'Mine');

const labelOf = (combobox: HTMLElement) => document.querySelector(`label[for="${combobox.id}"]`)?.textContent;

describe('BulkBundleDialog', () => {
	it('keeps a missing pick marked and blocks Save until a replacement is picked', () => {
		renderDialog({ missing: talentsMissing });
		const trigger = screen.getByRole('combobox', { name: /Talents/ });
		expect(trigger.textContent).toContain('Arms 31/20 (missing)');
		expect(trigger.getAttribute('aria-invalid')).toBe('true');
		expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(true);
	});

	it('repairs the other bundles missing the part when the box stays ticked', async () => {
		const onSave = renderDialog({ missing: talentsMissing });
		await pickMine();
		const box = screen.getByRole('checkbox', { name: 'Also use it in 2 other bundles missing "Arms 31/20"' });
		expect(box.getAttribute('aria-checked')).toBe('true');
		fireEvent.click(screen.getByRole('button', { name: 'Save' }));
		expect(onSave).toHaveBeenCalledTimes(1);
		const [saved, repairs] = onSave.mock.calls[0];
		expect(saved.talents).toMatchObject({ name: 'Mine', preset: false });
		expect(repairs).toEqual([{ part: 'talents', from: MISSING_TALENTS, to: MINE }]);
	});

	it('repairs nothing else when the box is unticked', async () => {
		const onSave = renderDialog({ missing: talentsMissing });
		await pickMine();
		fireEvent.click(screen.getByRole('checkbox', { name: 'Also use it in 2 other bundles missing "Arms 31/20"' }));
		fireEvent.click(screen.getByRole('button', { name: 'Save' }));
		expect(onSave.mock.calls[0][0].talents).toMatchObject({ name: 'Mine', preset: false });
		expect(onSave.mock.calls[0][1]).toEqual([]);
	});

	it('offers no repair of the other bundles when the replacement is Current', async () => {
		const onSave = renderDialog({ missing: talentsMissing });
		await click(screen.getByRole('combobox', { name: /Talents/ }));
		await click(screen.getByRole('option', { name: 'Current talents' }));
		expect(screen.queryByRole('checkbox')).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'Save' }));
		expect(onSave.mock.calls[0][1]).toEqual([]);
	});

	it('lists the gear set, talents and rotation pickers, then one per settings group', () => {
		renderDialog({ bundle: null });
		const dialog = screen.getByTestId('bulk-bundle-dialog');

		expect(within(dialog).getAllByRole('combobox').map(labelOf)).toEqual([
			'Gear set',
			'Talents',
			'Rotation',
			'Character',
			'Consumables',
			'Buffs & Debuffs',
		]);
	});

	it('saving with a Consumables pick stores that ref and leaves `settings` unset', async () => {
		const onSave = renderDialog({ bundle: null });

		await pick(/Consumables/, 'Cheap farm');
		await click(screen.getByRole('button', { name: 'Save' }));

		const [saved] = onSave.mock.calls[0];
		expect(saved.consumables).toMatchObject({ name: 'Cheap farm', preset: false });
		expect(saved.character).toMatchObject({ name: '', preset: false });
		expect(saved.buffs).toMatchObject({ name: '', preset: false });
		expect(saved.settings).toBeUndefined();
	});

	it('shows an unavailable pick without blocking Save, and keeps it', async () => {
		const onSave = renderDialog({
			bundle: bundle(GONE_GEAR, MINE),
			missing: [{ part: 'gearSet', ref: GONE_GEAR, kind: 'unavailable', others: 0 }],
		});
		const trigger = screen.getByRole('combobox', { name: /Gear set/ });
		expect(trigger.textContent).toContain('Pre-BiS (Prot) (not available)');
		expect(trigger.getAttribute('aria-invalid')).not.toBe('true');
		fireEvent.change(screen.getByTestId('bulk-bundle-name'), { target: { value: 'Renamed' } });
		fireEvent.click(screen.getByRole('button', { name: 'Save' }));
		expect(onSave.mock.calls[0][0].gearSet).toMatchObject({ name: 'Pre-BiS', preset: true, group: 'Prot' });
		expect(onSave.mock.calls[0][1]).toEqual([]);
	});

	it('starts a gear preset stored without a phase at the one the list resolved it to, so saving writes the phase', () => {
		const stored: SavedRef = { name: 'Preraid', preset: true };
		const onSave = renderDialog({
			bundle: bundle(stored, MINE),
			options: { ...options, gearSets: [...options.gearSets, { ref: { ...stored, phase: 2 }, label: 'Preraid (P2)' }] },
		});
		fireEvent.click(screen.getByRole('button', { name: 'Save' }));
		expect(onSave.mock.calls[0][0].gearSet).toMatchObject({ name: 'Preraid', preset: true, phase: 2 });
	});

	describe('names', () => {
		const withName = { bundle: bundle(ref('Raid set'), MINE), takenLabels: ['Current bundle', 'Fury raid'] };
		const nameField = () => screen.getByRole('textbox', { name: 'Name' });

		it('shows the label the picks give the bundle as the name’s placeholder, following the picks', async () => {
			renderDialog({ ...withName, bundle: null });

			expect(nameField().getAttribute('placeholder')).toBe('Current gear · Current talents · Current rotation · Current settings');
			await pickMine();
			expect(nameField().getAttribute('placeholder')).toBe('Current gear · Mine · Current rotation · Current settings');
			await pick(/Character/, 'Raid night');
			await pick(/Buffs & Debuffs/, 'Full raid');
			expect(nameField().getAttribute('placeholder')).toBe('Current gear · Mine · Current rotation · Raid night / Current settings / Full raid');
		});

		it('keeps Save off while the name is another bundle’s label, whatever its case and spaces, and says so', () => {
			renderDialog(withName);
			const save = screen.getByTestId('bulk-bundle-save');

			fireEvent.change(nameField(), { target: { value: ' fury RAID ' } });

			expect(save.hasAttribute('disabled')).toBe(true);
			expect(nameField().getAttribute('aria-invalid')).toBe('true');
			expect(screen.getByText('Name already used')).toBeTruthy();

			fireEvent.change(nameField(), { target: { value: ' fury RAID 2' } });

			expect(save.hasAttribute('disabled')).toBe(false);
			expect(screen.queryByText('Name already used')).toBeNull();
		});

		it('saves the name trimmed on Enter', () => {
			const onSave = renderDialog(withName);

			fireEvent.change(nameField(), { target: { value: '  Arms main  ' } });
			fireEvent.keyDown(nameField(), { key: 'Enter' });

			expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Arms main' }), []);
		});
	});
});
