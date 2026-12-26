import { APLRotation_Type } from '@generated/proto/apl';
import { Race, Spec } from '@generated/proto/common';
import { describe, expect, it } from 'vitest';

import { makePresetBuildFromJSON } from './preset_utils';

const buildFrom = (player: Record<string, unknown>) =>
	makePresetBuildFromJSON('p', Spec.SpecProtectionWarrior, { player: { class: 'ClassWarrior', ...player } });

describe('makePresetBuildFromJSON player timings', () => {
	// The three tank specs' default build is an encounter-only export: it names a healing model and
	// nothing else, and proto3 hands back 0 for every scalar it does not mention. Copying that 0
	// into the build made it indistinguishable from a preset that means 0.
	it('omits the timings an encounter-only build never states', () => {
		const build = buildFrom({ healingModel: { burstWindow: 6 }, inFrontOfTarget: true });

		expect(build.settings?.playerOptions).not.toHaveProperty('reactionTimeMs');
		expect(build.settings?.playerOptions).not.toHaveProperty('channelClipDelayMs');
		expect(build.settings?.playerOptions).not.toHaveProperty('channelClipDelayMaxMs');
	});

	it('keeps the ones a build does state', () => {
		const build = buildFrom({ reactionTimeMs: 100, channelClipDelayMs: 50 });

		expect(build.settings?.playerOptions?.reactionTimeMs).toBe(100);
		expect(build.settings?.playerOptions?.channelClipDelayMs).toBe(50);
	});

	// A clip delay may start at 0, so a range from 0 is stated by its top.
	it('keeps a clip delay range that starts at 0', () => {
		const build = buildFrom({ channelClipDelayMaxMs: 250 });

		expect(build.settings?.playerOptions?.channelClipDelayMs).toBe(0);
		expect(build.settings?.playerOptions?.channelClipDelayMaxMs).toBe(250);
	});
});

describe('makePresetBuildFromJSON settings', () => {
	it('takes the player settings of a file that states no spec options', () => {
		const build = buildFrom({ race: 'RaceOrc', inFrontOfTarget: true });

		expect(build.settings?.race).toBe(Race.RaceOrc);
		expect(build.settings?.playerOptions).toMatchObject({ inFrontOfTarget: true, distanceFromTarget: 0 });
	});

	it('states the item swap set a file holds', () => {
		const build = buildFrom({ enableItemSwap: true, itemSwap: { items: [{ id: 1 }] } });

		expect(build.settings?.playerOptions?.enableItemSwap).toBe(true);
		expect(build.settings?.playerOptions?.itemSwap?.items).toEqual([expect.objectContaining({ id: 1 })]);
	});

	it('turns item swap off for settings that hold no item swap set', () => {
		expect(buildFrom({}).settings?.playerOptions?.enableItemSwap).toBe(false);
	});
});

describe('makePresetBuildFromJSON rotation', () => {
	it('switches the rotation to Auto for a file that holds an Auto rotation', () => {
		const build = buildFrom({ rotation: { type: 'TypeAuto' } });

		expect(build.rotationType).toBe(APLRotation_Type.TypeAuto);
		expect(build).not.toHaveProperty('rotation');
	});

	it('keeps the rotation of any other type and leaves the rotation type to it', () => {
		const build = buildFrom({ rotation: { type: 'TypeAPL', priorityList: [] } });

		expect(build.rotation?.rotation.rotation?.type).toBe(APLRotation_Type.TypeAPL);
		expect(build).not.toHaveProperty('rotationType');
	});
});
