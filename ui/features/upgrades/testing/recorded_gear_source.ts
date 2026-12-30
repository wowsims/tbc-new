import type { GearSource, PlayerGear } from '../model/engine/seams/gear-source';

export class RecordedGearSource implements GearSource {
	constructor(private readonly data: { gear: ReadonlyMap<string, PlayerGear> }) {}

	async readGear(): Promise<PlayerGear> {
		const [gear, ...rest] = this.data.gear.values();
		if (!gear || rest.length > 0) {
			throw new Error(`expected one recorded gear, got ${this.data.gear.size}`);
		}
		return gear;
	}
}
