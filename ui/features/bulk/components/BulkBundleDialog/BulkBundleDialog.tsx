import { BulkBuildBundle } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { Button } from '@ui-kit/Button';
import { Dialog } from '@ui-kit/Dialog';
import { FieldLabel, HelpText, Input, Select } from '@ui-kit/FormControl';
import { useId, useState } from 'react';

import {
	bundleLabel,
	bundleNameTaken,
	type bundleOptions,
	type BundlePart,
	bundlePartLabel,
	bundleRefs,
	type BundleRepair,
	CURRENT_REF,
	type MissingPart,
} from '../../model/builds/bundles';
import { findByRef, holdsRef, refName, sameRef, type SavedRef } from '../../model/builds/saved_refs';

export interface BulkBundleDialogProps {
	open: boolean;
	/** Null for a new bundle. */
	bundle: BulkBuildBundle | null;
	options: ReturnType<typeof bundleOptions>;
	/** The labels the name may not take, the bundle's own left out. */
	takenLabels: readonly string[];
	/** The edited bundle's parts no entry holds, empty for a new bundle, each with how many other bundles miss the same ref. */
	missing: ReadonlyArray<MissingPart & { others: number }>;
	onSave(bundle: BulkBuildBundle, repairs: readonly BundleRepair[]): void;
	onClose(): void;
}

const PICKERS: ReadonlyArray<{ id: BundlePart; options: keyof BulkBundleDialogProps['options'] }> = [
	{ id: 'gearSet', options: 'gearSets' },
	{ id: 'talents', options: 'talents' },
	{ id: 'rotation', options: 'rotations' },
	{ id: 'settings', options: 'settings' },
];

type Picks = Record<BundlePart, SavedRef>;

const MISSING_VALUE = 'missing';

type PartOptions = ReadonlyArray<{ ref: SavedRef; label: string }>;

// A ref no option holds stays, so a missing pick shows as missing. A bundle without the part starts at Current. A gear
// preset ref stored without a phase starts at the option the bundle list resolved it to, so saving writes the phase; one
// the list found missing or unavailable stays as stored.
const startPick = (ref: SavedRef | undefined, options: PartOptions, resolved: boolean): SavedRef =>
	ref ? (resolved && findByRef(options, ref, option => option.ref)?.ref) || ref : CURRENT_REF;

// A ref no option holds reads as its own name.
const optionLabel = (options: PartOptions, ref: SavedRef): string => options.find(option => sameRef(option.ref, ref))?.label ?? refName(ref);

const bundleOf = (picks: Picks, name: string): BulkBuildBundle => BulkBuildBundle.create({ ...bundleRefs(picks), checked: true, name: name.trim() });

// Save stays off while every pick is Current, since that bundle is the Current bundle's row. It also stays off while the
// name is another bundle's label, or a missing pick has no replacement. An unavailable pick stays and never blocks it.
// Each ticked box repairs the other bundles missing the pick's original ref with the replacement, unless that is Current.
export const BulkBundleDialog = ({ open, bundle, options, takenLabels, missing, onSave, onClose }: BulkBundleDialogProps) => {
	const idPrefix = useId();
	const [name, setName] = useState(bundle?.name ?? '');
	const [picks, setPicks] = useState<Picks>(() => ({
		gearSet: startPick(bundle?.gearSet, options.gearSets, !missing.some(part => part.part === 'gearSet')),
		talents: startPick(bundle?.talents, options.talents, !missing.some(part => part.part === 'talents')),
		rotation: startPick(bundle?.rotation, options.rotations, !missing.some(part => part.part === 'rotation')),
		settings: startPick(bundle?.settings, options.settings, !missing.some(part => part.part === 'settings')),
	}));
	const [declined, setDeclined] = useState<readonly BundlePart[]>([]);
	const nameTaken = bundleNameTaken(name, takenLabels);
	// Current is no replacement for another bundle, since one whose other parts are Current would become the Current
	// bundle's row.
	const states = PICKERS.map(({ id, options: key }) => {
		const part = missing.find(item => item.part === id);
		const held = holdsRef(
			options[key].map(option => option.ref),
			picks[id],
		);
		const others = part?.kind === 'missing' && held && !sameRef(picks[id], CURRENT_REF) ? part.others : 0;
		return { id, key, kind: part?.kind, from: part?.ref, held, others };
	});
	const repairs: BundleRepair[] = states
		.filter(state => state.others > 0 && !declined.includes(state.id))
		.map(state => ({ part: state.id, from: state.from!, to: picks[state.id] }));
	const canSave =
		!nameTaken && !states.some(state => state.kind === 'missing' && !state.held) && Object.values(picks).some(ref => !sameRef(ref, CURRENT_REF));
	const save = () => {
		onSave(bundleOf(picks, name), repairs);
		onClose();
	};
	const nameId = `${idPrefix}-name`;

	return (
		<Dialog
			open={open}
			onOpenChange={next => !next && onClose()}
			size="md"
			title={i18n.t(bundle ? 'bulk_tab.builds.bundles.dialog_edit' : 'bulk_tab.builds.bundles.dialog_new')}
			testId="bulk-bundle-dialog"
			footer={
				<div className="flex gap-2">
					<Button variant="outline-cancel" onClick={onClose}>
						{i18n.t('common.cancel')}
					</Button>
					<Button variant="primary" disabled={!canSave} onClick={save} data-testid="bulk-bundle-save">
						{i18n.t('bulk_tab.builds.bundles.save')}
					</Button>
				</div>
			}>
			<div className="grid gap-4">
				<div className="grid gap-1">
					<FieldLabel htmlFor={nameId}>{i18n.t('bulk_tab.builds.bundles.name')}</FieldLabel>
					<Input
						id={nameId}
						type="text"
						placeholder={bundleLabel({
							gear: optionLabel(options.gearSets, picks.gearSet),
							talents: optionLabel(options.talents, picks.talents),
							rotation: optionLabel(options.rotations, picks.rotation),
							settings: optionLabel(options.settings, picks.settings),
						})}
						aria-invalid={nameTaken}
						value={name}
						onChange={event => setName(event.currentTarget.value)}
						onKeyDown={event => {
							if (event.key === 'Enter' && canSave) save();
						}}
						data-testid="bulk-bundle-name"
					/>
					{nameTaken && <HelpText className="text-danger">{i18n.t('bulk_tab.builds.bundles.name_taken')}</HelpText>}
				</div>
				{states.map(({ id, key, kind, from, held, others }) => {
					const selectId = `${idPrefix}-${id}`;
					const index = options[key].findIndex(option => sameRef(option.ref, picks[id]));
					const missingPick = kind === 'missing' && !held;
					return (
						<div key={id} className="grid gap-1">
							<FieldLabel htmlFor={selectId}>{bundlePartLabel(id)}</FieldLabel>
							<Select
								id={selectId}
								aria-invalid={missingPick}
								className={missingPick ? 'border-danger' : undefined}
								value={index >= 0 ? String(index) : MISSING_VALUE}
								onChange={event => {
									const picked = options[key][Number(event.currentTarget.value)];
									if (picked) setPicks(current => ({ ...current, [id]: picked.ref }));
								}}
								data-testid={`bulk-bundle-${id}`}>
								{index < 0 && (
									<option value={MISSING_VALUE} disabled>
										{i18n.t(missingPick ? 'bulk_tab.builds.bundles.missing_pick' : 'bulk_tab.builds.bundles.unavailable_pick', {
											name: refName(picks[id]),
										})}
									</option>
								)}
								{options[key].map((option, optionIndex) => (
									<option key={optionIndex} value={String(optionIndex)}>
										{option.label}
									</option>
								))}
							</Select>
							{missingPick && <HelpText className="text-danger">{i18n.t('bulk_tab.builds.bundles.missing_pick_help')}</HelpText>}
							{others > 0 && (
								<BooleanPicker
									modObject={null}
									config={{
										id: `${selectId}-others`,
										label: i18n.t('bulk_tab.builds.bundles.replace_others', { count: others, name: refName(from!) }),
										layout: 'inline',
										value: !declined.includes(id),
										onChange: checked => setDeclined(current => (checked ? current.filter(item => item !== id) : [...current, id])),
									}}
								/>
							)}
						</div>
					);
				})}
			</div>
		</Dialog>
	);
};
