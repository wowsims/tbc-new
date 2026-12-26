import { BulkResultRowView } from '@features/bulk/components/BulkResults/BulkResultRow';
import { DropsItemLabel } from '@features/bulk/components/DropsItemLabel';
import { ItemCell, ItemCellIcon } from '@ui-kit/ItemCell';
import { fn } from 'storybook/test';

import type { DropsRowFixture } from './bulk-drops';
import { wowheadIconUrl } from './gear';

// A result row's item cell with its slot name under it, as BulkResultRow draws one.
export const bulkResultItemCell = (icon: string, name: string, ilvl: number, slot: string) => (
	<div key={name} className="flex w-16 flex-col items-center gap-1">
		<ItemCell
			className="ui-bulk-result-item ui-bulk-item-cell mb-0 p-0 [&_.ui-item-picker-labels-container]:hidden"
			icon={
				<ItemCellIcon ilvl={ilvl}>
					<a className="ui-item-picker-icon" style={{ backgroundImage: `url('${wowheadIconUrl(icon)}')` }} />
				</ItemCellIcon>
			}
			name={name}
		/>
		<span className="max-w-full truncate text-xs text-muted">{slot}</span>
	</div>
);

// A Drops result row as the Items view draws one: the new item's cell, then its label. The real row fills every slot from
// the database. This one draws the new item's cell only.
export const dropsResultRow = ({ label, ...props }: DropsRowFixture) => (
	<BulkResultRowView showDamage onEquip={fn()} {...props}>
		{label && (
			<>
				<ItemCell
					className="ui-bulk-result-item ui-bulk-item-cell mb-0 p-0 [&_.ui-item-picker-labels-container]:hidden"
					icon={
						<ItemCellIcon ilvl={label.item.ilvl}>
							<a className="ui-item-picker-icon" style={{ backgroundImage: `url('${wowheadIconUrl(label.item.item.icon)}')` }} />
						</ItemCellIcon>
					}
					name={label.item.item.name}
				/>
				<div className="flex min-w-0 flex-1 items-center pl-1">
					<DropsItemLabel {...label} />
				</div>
			</>
		)}
	</BulkResultRowView>
);
