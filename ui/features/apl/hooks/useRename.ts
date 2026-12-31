import type { AplNameDialogProps } from '@features/apl/components/AplNameDialog';
import i18n from '@i18n/config';
import type { Player } from '@sim/player/player';
import { renameAPLReference } from '@sim/proto/apl_utils';
import { useState } from 'react';

/** Renames a group or a variable, along with every reference the rotation holds to it by name. `rename` opens the dialog. */
export const useRename = <T extends { name: string }>(
	player: Player<any>,
	{ type, item, list, itemName, inputLabel }: { type: 'group' | 'variable'; item: T | undefined; list: Array<T>; itemName: string; inputLabel: string },
) => {
	const [open, setOpen] = useState(false);
	const dialog: AplNameDialogProps = {
		open,
		title: i18n.t('rotation_tab.apl.nameModal.rename', { itemName }),
		inputLabel,
		confirmLabel: i18n.t('rotation_tab.apl.nameModal.renameConfirm'),
		defaultValue: item?.name,
		existingNames: list.filter(other => other !== item).map(other => other.name),
		onSubmit: name =>
			player.modifyAplRotation(rotation => {
				if (!item) return;
				renameAPLReference(rotation, { type, oldName: item.name, newName: name });
				item.name = name;
			}),
		onClose: () => setOpen(false),
	};
	return { rename: () => setOpen(true), dialog };
};
