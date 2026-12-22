import { useApl } from '@features/apl/context/AplContext';
import { type ACTION_ID_SET, actionIdSets } from '@features/apl/model/action_id_sets';
import type { DEFAULT_UNIT_REF } from '@features/apl/model/field_descriptors';
import { pathChoices, type PathOption } from '@features/apl/model/submenus';
import { ConnectedChoiceField } from '@features/inputs/components/ConnectedChoiceField';
import type { InputConfig } from '@features/inputs/input';
import { ActionID, UnitReference, UnitReference_Type as UnitType } from '@generated/proto/common';
import { useActionId } from '@sim/hooks/useActionId';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import { useUnitMetadataVersion } from '@sim/hooks/useUnitMetadataVersion';
import type { Player } from '@sim/player/player';
import { ActionId } from '@sim/proto/action_id';
import { subscribeAll, subscribeUnitMetadata } from '@sim/state/subscriptions';
import { useEffect, useMemo, useRef, useState } from 'react';

import { ActionIdIcon } from './ActionIdIcon';

/** The four sets whose entries are auras, and so want the buff's tooltip rather than the spell's. */
const AURA_SETS: ReadonlySet<ACTION_ID_SET> = new Set(['auras', 'stackable_auras', 'icd_auras', 'exclusive_effect_auras']);

export interface ActionIdFieldProps {
	player: Player<any>;
	config: InputConfig<Player<any>, ActionID> & { id: string };
	actionIdSet: ACTION_ID_SET;
	/** The sibling field naming the unit whose spells or auras to offer. Absent means "no unit". */
	unitRefField: string | undefined;
	defaultUnitRef: DEFAULT_UNIT_REF;
	/** The kind's impl message, which is where `unitRefField` is read from. */
	getParentValue: () => any;
}

const sameActionId = (a: ActionId | undefined, b: ActionId | undefined) => (a == null) == (b == null) && (!a || a.equals(b!));

/**
 * The spell or aura a field names.
 *
 * Two things it does beyond binding a choice field:
 *
 * - **The option list is asynchronous and follows a unit.** `getActionIDs` reads the metadata of
 *   whatever `unitRefField` points at. The effect's cleanup is what discards a stale await, and the
 *   dependency array is what stops a rotation edit that leaves the unit alone re-reading anything.
 *   A metadata *notification* still forces a refetch, because metadata is mutated in place.
 * - **A selection the list does not contain still shows.** It becomes an extra option, and an id
 *   with no ids at all deliberately matches nothing so the picker falls back to its placeholder.
 */
export const ActionIdField = ({ player, config, actionIdSet, unitRefField, defaultUnitRef, getParentValue }: ActionIdFieldProps) => {
	const set = actionIdSets[actionIdSet];
	const useBuffAura = AURA_SETS.has(actionIdSet);

	const parentRef = useRef(getParentValue);
	parentRef.current = getParentValue;

	const defaultRef = useMemo(() => UnitReference.create({ type: defaultUnitRef == 'self' ? UnitType.Self : UnitType.CurrentTarget }), [defaultUnitRef]);

	// The referenced unit can change with the rotation, and its metadata can change on its own.
	const { isPrepull, changeSource } = useApl();
	const subscribe = useMemo(() => subscribeAll([changeSource(player), subscribeUnitMetadata(player.sim)]), [player, changeSource]);
	const view = useStoreSubscribe(subscribe, () => ({
		metadata: player.sim.getUnitMetadata(unitRefField ? parentRef.current()[unitRefField] : UnitReference.create(), player, defaultRef),
		source: config.getValue(player),
	}));

	// Metadata is mutated in place. This counter is what forces the refetch off the notification.
	const metadataEpoch = useUnitMetadataVersion(player.sim);

	const [available, setAvailable] = useState<Array<PathOption<ActionId>>>([]);
	const { metadata } = view;
	useEffect(() => {
		if (!metadata) return;
		let live = true;
		set.getActionIDs(metadata).then(values => {
			if (!live) return;
			setAvailable(
				values
					// An entry the sim only accepts in the other list is not offered. See
					// `ActionIdOption.listScope`.
					.filter(value => !value.listScope || value.listScope === (isPrepull ? 'prepull' : 'priority'))
					.map(value => ({
						value: value.value,
						label: (
							<>
								<ActionIdIcon actionId={value.value} useBuffAura={useBuffAura} />
								{value.value.name}
							</>
						),
						submenu: value.submenu,
						tooltip: value.tooltip,
					})),
			);
		});
		return () => {
			live = false;
		};
	}, [metadata, metadataEpoch, set, useBuffAura, isPrepull]);

	const selected = useMemo(() => (view.source ? ActionId.fromProto(view.source) : ActionId.fromEmpty()), [view.source]);
	const isMissing = selected.anyId() != 0 && !available.some(option => sameActionId(option.value, selected));
	const { name: missingName } = useActionId(isMissing ? selected : undefined);

	const choices = useMemo(() => {
		const built = pathChoices(
			isMissing
				? [
						...available,
						{
							value: selected,
							label: (
								<>
									<ActionIdIcon actionId={selected} useBuffAura={useBuffAura} />
									{missingName}
								</>
							),
						},
					]
				: available,
			sameActionId,
		);
		// A truthy optionTree even with no submenu paths: the list arrives async, and picking the
		// menu by optionTree presence would swap the select trigger for the menu one the moment the
		// first submenu-bearing batch lands.
		return { options: built.options, optionTree: built.optionTree ?? (() => built.options) };
	}, [available, isMissing, selected, missingName, useBuffAura]);

	const boundConfig = {
		...config,
		sourceToValue: (source: ActionID) => (source ? ActionId.fromProto(source) : ActionId.fromEmpty()),
		// The kind-swap pre-fill reads the old kind's fields even where the user never filled one in, so
		// an absent value hands back the empty proto the field spec mints rather than throwing.
		valueToSource: (value: ActionId | undefined) => (value ? value.toProto() : ActionID.create()),
	};

	return (
		<ConnectedChoiceField<Player<any>, ActionID, ActionId>
			modObject={player}
			config={boundConfig}
			options={choices.options}
			optionTree={choices.optionTree}
			equals={sameActionId}
			variant="link"
			placeholder={set.defaultLabel}
		/>
	);
};
