import { AplList, type AplListEntryProps, AplRevealTarget } from '@features/apl/components/AplList';
import { AplListItem, type AplListItemProps } from '@features/apl/components/AplListItem';
import { ListItemHeader, type ListItemHeaderProps } from '@features/apl/components/ListItemHeader';
import type { APLListItem, APLPrepullAction } from '@generated/proto/apl';
import { Tree } from '@ui-kit/Tree';

export interface AplActionRowProps<T extends APLListItem | APLPrepullAction>
	extends AplListItemProps<T>, Pick<AplListEntryProps, 'id' | 'label' | 'muted' | 'actions'>, Pick<ListItemHeaderProps<T>, 'getValidations'> {}

/** One row of the pre-pull list, the priority list or a group: its handle, validations, eye and menu around its action. */
export const AplActionRow = <T extends APLListItem | APLPrepullAction>({ id, label, muted, actions, getValidations, ...item }: AplActionRowProps<T>) => (
	<AplList.Item
		id={id}
		label={label}
		muted={muted}
		aside={<ListItemHeader player={item.player} getItem={item.config.getValue} getValidations={getValidations} />}
		actions={actions}>
		<Tree.Item.Body>
			<AplRevealTarget getItem={() => item.config.getValue(item.player)}>
				<AplListItem {...item} />
			</AplRevealTarget>
		</Tree.Item.Body>
	</AplList.Item>
);
