import { groupRecord, SETTINGS_GROUPS } from '@features/settings/model/settings_groups';
import { BulkBuildBundle } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { Button } from '@ui-kit/Button';
import { ChoiceField } from '@ui-kit/ChoiceField';
import { Dialog } from '@ui-kit/Dialog';
import { Field } from '@ui-kit/Field';
import { Input } from '@ui-kit/FormControl';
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

export interface BulkBundleDialogViewProps {
	open: boolean;
	onOpenChange(open: boolean): void;
	title: string;
	/** `placeholder` is the label the picks give the bundle, which it keeps while the name is empty. */
	name: { value: string; placeholder: string; taken: boolean; onChange(name: string): void };
	pickers: ReadonlyArray<{
		id: BundlePart;
		label: string;
		options: ReadonlyArray<{ value: SavedRef; label: string }>;
		value: SavedRef;
		onChange(ref: SavedRef): void;
		/** A pick no option holds: `placeholder` shows in its place, `invalid` marks it, and `help` says to pick another. */
		missing?: { placeholder: string; invalid: boolean; help?: string };
		/** The box under a replaced missing pick that repairs the other bundles missing it too. */
		replaceOthers?: { label: string; checked: boolean; onChange(checked: boolean): void };
	}>;
	canSave: boolean;
	onSave(): void;
}

export const BulkBundleDialogView = ({ open, onOpenChange, title, name, pickers, canSave, onSave }: BulkBundleDialogViewProps) => {
	const idPrefix = useId();
	const nameId = `${idPrefix}-name`;
	return (
		<Dialog
			open={open}
			onOpenChange={onOpenChange}
			size="md"
			title={title}
			testId="bulk-bundle-dialog"
			footer={
				<div className="flex gap-2">
					<Button variant="outline-cancel" onClick={() => onOpenChange(false)}>
						{i18n.t('common.cancel')}
					</Button>
					<Button variant="primary" disabled={!canSave} onClick={onSave} data-testid="bulk-bundle-save">
						{i18n.t('bulk_tab.builds.bundles.save')}
					</Button>
				</div>
			}>
			<div className="grid gap-4">
				<Field
					id={nameId}
					label={i18n.t('bulk_tab.builds.bundles.name')}
					description={name.taken ? i18n.t('bulk_tab.builds.bundles.name_taken') : undefined}>
					<Input
						id={nameId}
						type="text"
						placeholder={name.placeholder}
						aria-invalid={name.taken}
						value={name.value}
						onChange={event => name.onChange(event.target.value)}
						onKeyDown={event => {
							if (event.key === 'Enter' && canSave) onSave();
						}}
						data-testid="bulk-bundle-name"
					/>
				</Field>
				{pickers.map(picker => (
					<div key={picker.id} className="grid gap-2">
						<ChoiceField<SavedRef>
							id={`${idPrefix}-${picker.id}`}
							label={picker.label}
							options={picker.options}
							value={picker.value}
							equals={sameRef}
							placeholder={picker.missing?.placeholder}
							invalid={picker.missing?.invalid}
							description={picker.missing?.help}
							onChange={picker.onChange}
						/>
						{picker.replaceOthers && (
							<BooleanPicker
								id={`${idPrefix}-${picker.id}-others`}
								label={picker.replaceOthers.label}
								layout="inline"
								size="xs"
								value={picker.replaceOthers.checked}
								onChange={picker.replaceOthers.onChange}
							/>
						)}
					</div>
				))}
			</div>
		</Dialog>
	);
};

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
	...SETTINGS_GROUPS.map(group => ({ id: group, options: group })),
];

type Picks = Record<BundlePart, SavedRef>;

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
	const [name, setName] = useState(bundle?.name ?? '');
	const [picks, setPicks] = useState<Picks>(() => ({
		gearSet: startPick(bundle?.gearSet, options.gearSets, !missing.some(part => part.part === 'gearSet')),
		talents: startPick(bundle?.talents, options.talents, !missing.some(part => part.part === 'talents')),
		rotation: startPick(bundle?.rotation, options.rotations, !missing.some(part => part.part === 'rotation')),
		...groupRecord(group => startPick(bundle?.[group], options[group], !missing.some(part => part.part === group))),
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

	return (
		<BulkBundleDialogView
			open={open}
			onOpenChange={next => !next && onClose()}
			title={i18n.t(bundle ? 'bulk_tab.builds.bundles.dialog_edit' : 'bulk_tab.builds.bundles.dialog_new')}
			name={{
				value: name,
				placeholder: bundleLabel({
					gear: optionLabel(options.gearSets, picks.gearSet),
					talents: optionLabel(options.talents, picks.talents),
					rotation: optionLabel(options.rotations, picks.rotation),
					...groupRecord(group => optionLabel(options[group], picks[group])),
				}),
				taken: nameTaken,
				onChange: setName,
			}}
			pickers={states.map(({ id, key, kind, from, held, others }) => ({
				id,
				label: bundlePartLabel(id),
				options: options[key].map(({ ref, label }) => ({ value: ref, label })),
				value: picks[id],
				onChange: (ref: SavedRef) => setPicks(current => ({ ...current, [id]: ref })),
				missing:
					kind === 'missing' && !held
						? {
								placeholder: i18n.t('bulk_tab.builds.bundles.missing_pick', { name: refName(picks[id]) }),
								invalid: true,
								help: i18n.t('bulk_tab.builds.bundles.missing_pick_help'),
							}
						: kind === 'unavailable' && !held
							? { placeholder: i18n.t('bulk_tab.builds.bundles.unavailable_pick', { name: refName(picks[id]) }), invalid: false }
							: undefined,
				replaceOthers:
					others > 0
						? {
								label: i18n.t('bulk_tab.builds.bundles.replace_others', { count: others, name: refName(from!) }),
								checked: !declined.includes(id),
								onChange: (checked: boolean) => setDeclined(current => (checked ? current.filter(item => item !== id) : [...current, id])),
							}
						: undefined,
			}))}
			canSave={
				!nameTaken && !states.some(state => state.kind === 'missing' && !state.held) && Object.values(picks).some(ref => !sameRef(ref, CURRENT_REF))
			}
			onSave={() => {
				onSave(bundleOf(picks, name), repairs);
				onClose();
			}}
		/>
	);
};
