import { UnitReference, UnitReference_Type as UnitType } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { Player } from '@sim/player/player';
import { type ActionId, defaultTargetIcon, getPetIconFromName } from '@sim/proto/action_id';
import type { ResolvedIcon } from '@ui-kit/Field/types';
import type { IconName } from '@ui-kit/Icon';

import { type UNIT_SET, unitSets } from './unit_sets';

const label = (key: string) => i18n.t(`rotation_tab.apl.helpers.unit_labels.${key}`);

/** One unit as a unit field offers it: the reference, and the text, icon and class colour it shows with. */
export interface UnitValue {
	value: UnitReference | undefined;
	text?: string;
	icon?: IconName;
	iconUrl?: string;
	color?: string;
}

/** A `UnitValue` whose icon may still be an `ActionId` to resolve (a pet's). */
export interface UnitModel extends Omit<UnitValue, 'iconUrl'> {
	iconUrl?: string | ActionId;
}

/** The `UnitValue` a unit picker takes: an `ActionId` icon becomes the url it resolved to, or none yet. */
export const withIconUrl = (unit: UnitModel, resolved?: ResolvedIcon): UnitValue => ({
	...unit,
	iconUrl: typeof unit.iconUrl === 'string' ? unit.iconUrl : resolved?.iconUrl,
});

/** The icon, text and reference one unit shows as. */
export const refToValue = (ref: UnitReference | undefined, player: Player<any>, targetUI: boolean | undefined): UnitModel => {
	if (!ref || ref.type == UnitType.Unknown) {
		return { value: ref, icon: targetUI ? 'bullseye' : 'user', text: targetUI ? label('current_target') : label('self') };
	}
	switch (ref.type) {
		case UnitType.Self:
			return { value: ref, icon: 'user', text: label('self') };
		case UnitType.CurrentTarget:
			return { value: ref, icon: 'bullseye', text: label('current_target') };
		case UnitType.PreviousTarget:
			return { value: ref, icon: 'arrow-left', text: label('previous_target') };
		case UnitType.NextTarget:
			return { value: ref, icon: 'arrow-right', text: label('next_target') };
		case UnitType.Player: {
			const other = player.sim.raid.getPlayer(ref.index);
			return other ? { value: ref, iconUrl: other.getSpecIcon(), text: `${label('player')} ${ref.index + 1}` } : { value: ref };
		}
		case UnitType.Target: {
			const targetMetadata = player.sim.encounter.targetsMetadata.asList()[ref.index];
			return targetMetadata ? { value: ref, iconUrl: defaultTargetIcon, text: `${label('target')} ${ref.index + 1}` } : { value: ref };
		}
		case UnitType.Pet: {
			const petMetadata = player.sim.getUnitMetadata(ref, player, UnitReference.create({ type: UnitType.Self }));
			let text = `${label('pet')} ${ref.index + 1}`;
			let iconUrl: string | ActionId | undefined;
			const petName = petMetadata?.getName();
			if (petName) {
				text = petName.substring(petName.indexOf(' - ') + ' - '.length);
				iconUrl = getPetIconFromName(text) || undefined;
			}
			return { value: ref, icon: iconUrl ? undefined : 'paw', iconUrl, text };
		}
		default:
			return { value: ref };
	}
};

export interface UnitOptionModel {
	unit: UnitModel;
	/** A pet is filed under its owner (or under the default unit, off the target UI). */
	submenu?: Array<UnitModel>;
}

/**
 * The unit set's options, each with the text, icon and colour it displays with. A pet's icon may still be an `ActionId`
 * to resolve.
 */
export const unitOptionModels = (unitSet: UNIT_SET, player: Player<any>): Array<UnitOptionModel> => {
	const set = unitSets[unitSet];
	return set.getUnits(player).map(ref => {
		const unit = refToValue(ref, player, set.targetUI);
		if (ref?.type != UnitType.Pet) return { unit };
		return { unit, submenu: [refToValue(set.targetUI ? ref.owner! : undefined, player, set.targetUI)] };
	});
};
