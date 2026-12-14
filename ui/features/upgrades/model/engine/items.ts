import { GemColor, ItemType } from '@generated/proto/common';
import { Database } from '@sim/proto/database';

export type ItemEntry = {
	name: string;
	sockets: GemColor[];
	stats: number[];
	socketBonus: number[];
	setId: number | null;
	setName: string | null;
	unique: boolean;
	itemType: ItemType;
	handType: number | null;
	weaponType: number | null;
	rangedWeaponType: number | null;
};

export function getItem(itemId: number): ItemEntry | undefined {
	const item = Database.getSync().getItemById(itemId);
	if (!item) return undefined;
	return {
		name: item.name,
		sockets: [...item.gemSockets],
		stats: item.stats,
		socketBonus: item.socketBonus,
		setId: item.setId || null,
		setName: item.setName || null,
		unique: item.unique,
		itemType: item.type,
		handType: item.handType || null,
		weaponType: item.weaponType || null,
		rangedWeaponType: item.rangedWeaponType || null,
	};
}

export function socketsFor(itemId: number): number[] {
	return getItem(itemId)?.sockets ?? [];
}
