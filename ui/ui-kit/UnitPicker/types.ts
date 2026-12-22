import type { UnitReference } from '@generated/proto/common';
import type { ActionId } from '@sim/proto/action_id';
import type { IconName } from '@ui-kit/Icon';

export interface UnitValue {
	value: UnitReference | undefined;
	text?: string;
	/** A kit glyph, for a unit without an image. */
	icon?: IconName;
	iconUrl?: string | ActionId;
	color?: string;
}
