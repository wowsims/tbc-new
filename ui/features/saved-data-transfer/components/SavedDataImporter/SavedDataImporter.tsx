import { ImportProblems } from '@features/import-export/importers/types';
import i18n from '@i18n/config';
import { useSimHost } from '@sim/context/SimHostContext';
import { Button } from '@ui-kit/Button';
import { Dialog } from '@ui-kit/Dialog';
import { TextArea } from '@ui-kit/FormControl';
import type { UseSavedDataResult } from '@ui-kit/hooks/useSavedData';
import { Icon } from '@ui-kit/Icon';
import { toastManager } from '@ui-kit/Toast';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { trackEvent } from '../../../../tracking/utils';
import { type ImportPlan, type ImportRow, tickedRows, withTicksKept } from '../../model/import_plan';
import { readSavedDataImport } from '../../model/read_import';
import { MAX_TEXT_LENGTH, type SavedDataType } from '../../model/transfer_text';
import { SavedDataTickList } from '../SavedDataTickList';

export interface SavedDataImporterProps<T> {
	type: SavedDataType;
	label: string;
	storage: Pick<UseSavedDataResult<T>, 'entries' | 'storedNames' | 'saveMany' | 'codec'>;
	presets: ReadonlyArray<{ name: string }>;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

const rowNote = ({ name, saveAs, savedAs, ticked }: ImportRow<unknown>): string | undefined => {
	if (savedAs === undefined && saveAs === name) return undefined;
	if (savedAs === undefined || ticked) return i18n.t('saved_data_transfer.saves_as', { name: saveAs });
	return savedAs === name ? i18n.t('saved_data_transfer.already_saved') : i18n.t('saved_data_transfer.already_saved_as', { name: savedAs });
};

export const SavedDataImporter = <T,>({
	type,
	label,
	storage: { entries, storedNames, saveMany, codec },
	presets,
	open,
	onOpenChange,
}: SavedDataImporterProps<T>) => {
	const host = useSimHost();
	const uploadInputId = useId();
	const [text, setText] = useState('');
	const [plan, setPlan] = useState<ImportPlan<T>>();
	const [problem, setProblem] = useState<string>();
	// Apart from `problem`, which the read clears as the text changes: a refused file empties the text too.
	const [refusedFile, setRefusedFile] = useState<string>();
	// What the player ticked in the text on show, since a write to the slot from another tab plans that text again.
	const ticks = useRef(new Map<string, boolean>());
	// How often the dialog has closed, so a file read that ends after a close leaves the next opening alone.
	const closes = useRef(0);

	const changeOpen = (next: boolean) => {
		if (!next) {
			closes.current++;
			setText('');
			setRefusedFile(undefined);
			ticks.current = new Map();
		}
		onOpenChange(next);
	};

	const editText = (next: string) => {
		ticks.current = new Map();
		setRefusedFile(undefined);
		setText(next);
	};

	const report = useCallback((error: unknown) => {
		if (error instanceof ImportProblems) setProblem(error.message);
		else toastManager.add({ variant: 'error', body: `Import error: ${error instanceof Error ? error.message : String(error)}` });
	}, []);

	useEffect(() => {
		setPlan(undefined);
		setProblem(undefined);
		if (!text) return;
		const run = new AbortController();
		readSavedDataImport(text, host, type, { codec, saved: entries, storedNames, presetNames: presets.map(({ name }) => name) }, run.signal).then(
			next => {
				if (!run.signal.aborted) setPlan(withTicksKept(next, ticks.current));
			},
			(error: unknown) => {
				if (!run.signal.aborted) report(error);
			},
		);
		return () => run.abort();
	}, [text, host, type, codec, entries, storedNames, presets, report]);

	const ticked = plan ? tickedRows(plan) : [];

	const runImport = () => {
		if (!plan || !ticked.length) return;
		if (!saveMany(ticked.map(({ saveAs, data }) => ({ name: saveAs, data })))) {
			setProblem(i18n.t('saved_data_transfer.refused.storage_full'));
			return;
		}
		trackEvent({ action: 'settings', category: 'import', label });
		changeOpen(false);
	};

	return (
		<Dialog
			open={open}
			onOpenChange={changeOpen}
			testId="saved-data-importer"
			title={i18n.t('saved_data_transfer.import_title', { type: i18n.t(`saved_data_transfer.types.${type}`) })}
			footer={
				<div className="flex gap-2">
					<Button as="label" htmlFor={uploadInputId} data-testid="upload-button" className="w-48">
						<Icon name="file-arrow-up" className="mr-1" />
						{i18n.t('import.json.upload_button')}
					</Button>
					<input
						type="file"
						id={uploadInputId}
						data-testid="importer-upload-input"
						className="hidden"
						hidden
						onChange={async event => {
							const file = event.target.files?.[0];
							if (!file) return;
							if (file.size > MAX_TEXT_LENGTH) {
								editText('');
								setRefusedFile(i18n.t('import.file_too_large'));
								return;
							}
							const opening = closes.current;
							const uploaded = await file.text();
							if (closes.current !== opening) return;
							editText(uploaded);
						}}
					/>
					<Button data-testid="import-button" className="w-48" disabled={!ticked.length} onClick={runImport}>
						<Icon name="download" style="base" className="mr-1" />
						{plan ? i18n.t('saved_data_transfer.import_button', { count: ticked.length }) : i18n.t('import.json.import_button')}
					</Button>
				</div>
			}>
			<div className="flex flex-col">
				<p>{i18n.t('saved_data_transfer.import_instructions')}</p>
				<TextArea
					spellCheck={false}
					data-testid="importer-textarea"
					className="h-[20vh] w-full resize-none"
					value={text}
					onChange={event => editText(event.currentTarget.value)}
				/>
				{plan && (
					<>
						<SavedDataTickList
							rows={plan.rows.map(row => ({ name: row.name, note: rowNote(row), checked: row.ticked }))}
							onChange={(index, checked) => {
								ticks.current.set(plan.rows[index].name, checked);
								setPlan(withTicksKept(plan, ticks.current));
							}}
						/>
						{plan.unreadable > 0 && (
							<p className="mb-0 text-sm" data-testid="saved-data-import-unreadable">
								{i18n.t('saved_data_transfer.unreadable', { count: plan.unreadable })}
							</p>
						)}
					</>
				)}
				{(refusedFile ?? problem) && (
					<p className="mt-2 mb-0 text-danger" role="alert" data-testid="importer-problems">
						{refusedFile ?? problem}
					</p>
				)}
			</div>
		</Dialog>
	);
};
