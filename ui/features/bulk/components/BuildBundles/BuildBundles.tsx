import type { BulkBuildBundle } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { usePlayer } from '@sim/context/SimHostContext';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { useMemo, useRef, useState } from 'react';

import { useBulkBuildsPlan } from '../../context/BulkBuildsContext';
import {
	addBulkBundle,
	bulkBundleList,
	bundleOptions,
	bundleProblem,
	type BundleRepair,
	countMissing,
	removeBulkBundle,
	repairBulkBundles,
	replaceBulkBundle,
	setBulkBundleChecked,
	setBulkCurrentBundleChecked,
	takenBundleLabels,
} from '../../model/builds/bundles';
import { BulkBundleDialog } from '../BulkBundleDialog';
import { BulkBundleList } from '../BulkBundleList';

interface DialogState {
	open: boolean;
	/** The stored bundle being edited, null for a new one. */
	bundle: BulkBuildBundle | null;
	// A fresh key per opening starts the dialog's picks from the bundle again.
	key: number;
}

// Renders under a `BulkBuildsProvider` in Builds mode, the only place it shows. Deleting a bundle unmounts the × that
// held focus, so focus moves to New bundle.
export const BuildBundles = () => {
	const player = usePlayer();
	const { sources, sameAs } = useBulkBuildsPlan()!;
	const { ready, current, parts, bundles, currentChecked } = sources;
	const [dialog, setDialog] = useState<DialogState>({ open: false, bundle: null, key: 0 });
	const newBundleRef = useRef<HTMLButtonElement>(null);

	const openDialog = (bundle: BulkBuildBundle | null) => setDialog(state => ({ open: true, bundle, key: state.key + 1 }));
	const list = useMemo(() => bulkBundleList(current, parts, bundles, currentChecked), [current, parts, bundles, currentChecked]);
	const rows = useMemo(() => {
		const labels = new Map<number, string>([[-1, i18n.t('bulk_tab.builds.bundles.current')], ...list.map(row => [row.index, row.label] as const)]);
		// Until the sim is ready no gear set is listed, so a bundle holding one would read as broken.
		return list
			.filter(row => ready || row.missing.length === 0)
			.map(row => {
				const earlier = sameAs.get(row.index);
				const sameAsLabel = row.duplicateOf ?? (earlier === undefined ? undefined : labels.get(earlier));
				return {
					key: String(row.index),
					label: row.label,
					checked: row.checked,
					disabledReason: sameAsLabel === undefined ? undefined : i18n.t('bulk_tab.builds.bundles.duplicate', { bundle: sameAsLabel }),
					problem: bundleProblem(row),
					parts: row.bundle.name ? row.parts : undefined,
				};
			});
	}, [list, sameAs, ready]);
	const options = useMemo(() => bundleOptions(parts), [parts]);

	// Found by identity, so removing an earlier bundle moves the edit along. Removing this one closes the dialog unsaved.
	const editing = dialog.bundle === null ? null : bundles.indexOf(dialog.bundle);
	const save = (bundle: BulkBuildBundle, repairs: readonly BundleRepair[]) => {
		if (editing === null) addBulkBundle(player, bundle);
		else replaceBulkBundle(player, editing, bundle);
		repairBulkBundles(player, repairs);
	};
	const editedMissing = (list.find(row => row.index === editing)?.missing ?? []).map(missing => ({
		...missing,
		others: missing.kind === 'missing' ? countMissing(list, missing.part, missing.ref, editing) : 0,
	}));

	return (
		<div className="grid gap-2">
			<BulkBundleList
				current={{
					label: i18n.t('bulk_tab.builds.bundles.current'),
					checked: currentChecked,
					onCheckedChange: checked => setBulkCurrentBundleChecked(player, checked),
				}}
				rows={rows}
				onCheckedChange={(key, checked) => setBulkBundleChecked(player, Number(key), checked)}
				onEdit={key => openDialog(bundles[Number(key)])}
				onDelete={key => {
					removeBulkBundle(player, Number(key));
					newBundleRef.current?.focus();
				}}
				testIds={{ list: 'bulk-bundles', row: 'bulk-bundle', current: 'bulk-bundle-current' }}
			/>
			<Button
				ref={newBundleRef}
				variant="outline-primary"
				size="sm"
				className="justify-self-start"
				onClick={() => openDialog(null)}
				data-testid="bulk-bundle-new">
				<Icon name="plus" className="mr-1" />
				{i18n.t('bulk_tab.builds.bundles.new')}
			</Button>
			{dialog.open && editing !== -1 && (
				<BulkBundleDialog
					key={dialog.key}
					open
					bundle={dialog.bundle}
					options={options}
					takenLabels={takenBundleLabels(list, bundles, editing)}
					missing={editedMissing}
					onSave={save}
					onClose={() => setDialog(state => ({ ...state, open: false }))}
				/>
			)}
		</div>
	);
};
