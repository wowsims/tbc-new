import { RaidFilterOption } from '@generated/proto/ui';

/** The zone of each raid. The zones in the database do not say whether they are a raid. */
export const RAID_ZONE_IDS: Partial<Record<RaidFilterOption, number>> = {
	[RaidFilterOption.RaidKara]: 3457,
	[RaidFilterOption.RaidGruul]: 3923,
	[RaidFilterOption.RaidMag]: 3836,
	[RaidFilterOption.RaidTK]: 3845,
	[RaidFilterOption.RaidSSC]: 3607,
	[RaidFilterOption.RaidMH]: 3606,
	[RaidFilterOption.RaidBT]: 3959,
	[RaidFilterOption.RaidZA]: 3805,
	[RaidFilterOption.RaidSWP]: 4075,
};

const RAID_ZONES: ReadonlySet<number> = new Set(Object.values(RAID_ZONE_IDS));

export const isRaidZone = (zoneId: number): boolean => RAID_ZONES.has(zoneId);

/** The raid zones an old `raids` filter list hides: the raids it leaves out. It is empty for an empty list, which hid none. */
export const hiddenRaidZoneIdsOf = (raids: ReadonlyArray<RaidFilterOption>): number[] =>
	raids.length
		? Object.entries(RAID_ZONE_IDS)
				.filter(([raid]) => !raids.includes(Number(raid)))
				.map(([, zoneId]) => zoneId)
		: [];
