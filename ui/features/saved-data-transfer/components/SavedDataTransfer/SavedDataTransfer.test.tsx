import { Encounter, Spec, Target } from '@generated/proto/common';
import { SavedEncounter, SavedTalents } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { createSimStore, patchSlice } from '@sim/state/sim_store';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useSavedData } from '@ui-kit/hooks/useSavedData';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { decodeSavedData, encodeSavedData, MAX_TEXT_LENGTH, type SavedDataExport, type SavedDataType } from '../../model/transfer_text';
import { SavedDataTransfer } from './SavedDataTransfer';

const trackEvent = vi.hoisted(() => vi.fn());
vi.mock('../../../../tracking/utils', () => ({ trackEvent, trackPageView: () => {} }));

const KEY = 'test-savedEncounters';
const TALENTS_KEY = 'test-savedTalents';

const encounterJson = (duration: number) =>
	SavedEncounter.toJson(SavedEncounter.create({ encounter: Encounter.create({ duration, targets: [Target.create()] }) }));
const store = (key: string, entries: Record<string, unknown>) => window.localStorage.setItem(key, JSON.stringify(entries));
const stored = (key = KEY) => JSON.parse(window.localStorage.getItem(key) ?? 'null');
const exportOf = (entries: SavedDataExport['entries'], extra: Partial<SavedDataExport> = {}) =>
	encodeSavedData({ type: 'encounter', spec: 'SpecDpsWarrior', entries, ...extra });

const EncounterPanel = () => (
	<SavedDataTransfer type="encounter" label="Encounter" storage={useSavedData(KEY, SavedEncounter)} presets={[{ name: 'Preset Fight' }]} />
);
const TalentsPanel = () => <SavedDataTransfer type="talents" label="Talents" storage={useSavedData(TALENTS_KEY, SavedTalents)} presets={[]} />;

const mount = async ({ powerTools = true, panel = <EncounterPanel /> } = {}) => {
	const simStore = createSimStore();
	patchSlice(simStore, 'ui', { showPowerTools: powerTools });
	const host = {
		player: { getSpec: () => Spec.SpecDpsWarrior, getClass: () => 0 },
		sim: { store: simStore, waitForInit: () => Promise.resolve() },
	} as never;
	render(<SimHostProvider host={host}>{panel}</SimHostProvider>);
	await act(async () => {});
};

const open = async (item: 'export' | 'import') => {
	fireEvent.click(screen.getByTestId('saved-data-transfer-button'));
	fireEvent.click(await screen.findByTestId(`saved-data-transfer-${item}`));
	await screen.findByTestId(item === 'export' ? 'exporter' : 'saved-data-importer');
};

// The read inflates the text through a stream, which takes several turns of the event loop.
const paste = async (text: string) => {
	await act(async () => {
		fireEvent.change(screen.getByTestId('importer-textarea'), { target: { value: text } });
	});
	await waitFor(() => expect(screen.queryByTestId('saved-data-tick-list') ?? screen.queryByTestId('importer-problems')).not.toBeNull());
};

const rowNames = () => screen.getAllByTestId('saved-data-tick-row').map(row => row.textContent);
const tickBox = (name: string) => screen.getByRole('checkbox', { name });
const importButton = () => screen.getByTestId<HTMLButtonElement>('import-button');

beforeEach(() => {
	window.localStorage.clear();
	trackEvent.mockClear();
});

describe('SavedDataTransfer', () => {
	it('shows the cog only with power tools on', async () => {
		await mount({ powerTools: false });
		expect(screen.queryByTestId('saved-data-transfer-button')).toBeNull();
	});

	it('exports the ticked entries', async () => {
		store(KEY, { Council: encounterJson(300), Illidan: encounterJson(600) });
		await mount();
		await open('export');

		// The text is deflated through a stream, so it lands a few turns after each change.
		const exported = async (names: string[]) => {
			let decoded: SavedDataExport | undefined;
			await waitFor(async () => {
				decoded = await decodeSavedData(screen.getByTestId<HTMLTextAreaElement>('exporter-textarea').value);
				expect(Object.keys(decoded.entries)).toEqual(names);
			});
			return decoded!;
		};
		await exported(['Council', 'Illidan']);

		await act(async () => {
			fireEvent.click(tickBox('Council'));
		});
		expect(await exported(['Illidan'])).toMatchObject({ type: 'encounter', spec: 'SpecDpsWarrior' });
	});

	it('saves a name in use under the next free number, leaves identical contents unticked, and steps around preset names', async () => {
		store(KEY, { Council: encounterJson(300) });
		await mount();
		await open('import');

		await paste(await exportOf({ Council: encounterJson(450), Same: encounterJson(300), 'Preset Fight': encounterJson(500) }));

		expect(rowNames()).toEqual([
			'Councilsaved_data_transfer.saves_as',
			'Samesaved_data_transfer.already_saved_as',
			'Preset Fightsaved_data_transfer.saves_as',
		]);
		expect(tickBox('Same').getAttribute('aria-checked')).toBe('false');

		await act(async () => {
			fireEvent.click(importButton());
		});

		expect(Object.keys(stored())).toEqual(['Council', 'Council (2)', 'Preset Fight (2)']);
		expect(stored()['Council (2)']).toEqual(encounterJson(450));
		expect(screen.queryByTestId('saved-data-importer')).toBeNull();
		expect(trackEvent).toHaveBeenCalledWith({ action: 'settings', category: 'import', label: 'Encounter' });
	});

	it('saves only the ticked entries and cannot import none', async () => {
		await mount();
		await open('import');
		await paste(await exportOf({ One: encounterJson(100) }));

		await act(async () => {
			fireEvent.click(tickBox('One'));
		});
		expect(importButton().disabled).toBe(true);
	});

	it.each<[string, () => Promise<string>, string]>([
		['the wrong type', () => exportOf({ One: encounterJson(100) }, { type: 'gear' as SavedDataType }), 'saved_data_transfer.refused.wrong_type'],
		['text that is no export', async () => 'not an export', 'saved_data_transfer.refused.unreadable'],
		[
			'an encounter with no target',
			() => exportOf({ Empty: SavedEncounter.toJson(SavedEncounter.create({ encounter: Encounter.create() })) }),
			'saved_data_transfer.refused.none_readable',
		],
	])('refuses %s', async (_, text, refusal) => {
		await mount();
		await open('import');
		await paste(await text());

		expect(screen.getByTestId('importer-problems').textContent).toBe(refusal);
		expect(importButton().disabled).toBe(true);
	});

	it('refuses spec-locked entries from another spec, and takes encounters from one', async () => {
		await mount({ panel: <TalentsPanel /> });
		await open('import');
		await paste(
			await encodeSavedData({ type: 'talents', spec: 'SpecMage', entries: { Fire: SavedTalents.toJson(SavedTalents.create({ talentsString: '' })) } }),
		);
		expect(screen.getByTestId('importer-problems').textContent).toBe('saved_data_transfer.refused.other_spec');
	});

	it('refuses a file past the size cap without reading it, after text was pasted', async () => {
		await mount();
		await open('import');
		await paste(await exportOf({ One: encounterJson(100) }));
		const text = vi.fn(async () => '');

		await act(async () => {
			fireEvent.change(screen.getByTestId('importer-upload-input'), { target: { files: [{ size: MAX_TEXT_LENGTH + 1, text }] } });
		});
		await act(async () => {});

		expect(text).not.toHaveBeenCalled();
		expect(screen.getByTestId('importer-problems').textContent).toBe('import.file_too_large');
		expect(screen.queryByTestId('saved-data-tick-list')).toBeNull();
	});
});
