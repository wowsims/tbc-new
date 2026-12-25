export type PlayerGearItem = {
	id: number;
	slot: string;
	randomSuffix?: number;
	enchant?: number;
	gems?: number[];
};

export type PlayerGear = {
	items: PlayerGearItem[];
};

export interface GearSource {
	readGear(): Promise<PlayerGear>;
}
