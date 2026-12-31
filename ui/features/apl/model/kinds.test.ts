import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { APLAction, APLRotation, APLValue } from '@generated/proto/apl';
import { Spec } from '@generated/proto/common';
import type { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import { itemSwapEnabledSpecs } from '@sim/spec_config';
import { getEnumValues } from '@sim/utils/collections';
import { makePlayer } from '@testing/apl/player';
import { describe, expect, it } from 'vitest';

import { actionKinds } from './action_kinds';
import { actionKindOptions, valueKindOptions } from './kind_options';
import { valueKinds } from './value_kinds';

const goSource = (dir: string): string =>
	readdirSync(dir, { withFileTypes: true })
		.map(entry => {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) return entry.name === 'proto' ? '' : goSource(path);
			// The Go build skips a file whose name starts with an underscore.
			return entry.name.endsWith('.go') && !/^_|_test\.go$/.test(entry.name) ? readFileSync(path, 'utf8') : '';
		})
		.join('\n');

const source = goSource(join(process.cwd(), 'sim'));

/** The kinds of a oneof the sim switches on, by the case-insensitive name the Go and the TypeScript code share. */
const readBySim = (message: string) => new Set([...source.matchAll(new RegExp(`\\bproto\\.${message}_(\\w+)`, 'g'))].map(match => match[1].toLowerCase()));

const protoKinds = (type: typeof APLValue | typeof APLAction, oneof: string) =>
	type.fields.filter(field => field.oneof === oneof).map(field => field.localName);

const players = (getEnumValues(Spec) as Array<Spec>)
	.filter(spec => spec !== Spec.SpecUnknown)
	.map(
		spec =>
			({
				...makePlayer(APLRotation.create()),
				getSpec: () => spec,
				getPlayerSpec: () => PlayerSpecs.fromProto(spec),
				getClass: () => PlayerSpecs.fromProto(spec).classID,
				getRaid: () => ({ size: () => 2 }),
			}) as unknown as Player<any>,
	);
// The app adds a spec here when its config has slots to swap.
itemSwapEnabledSpecs.push(Spec.SpecHunter);
const anywhere = (options: (player: Player<any>, isPrepull: boolean) => Array<{ value: string }>) =>
	new Set(players.flatMap(player => [false, true].flatMap(isPrepull => options(player, isPrepull).map(option => option.value))));

const unread = (kinds: Array<string>, read: Set<string>) => kinds.filter(kind => !read.has(kind.toLowerCase())).sort();

describe('the kinds the editor knows', () => {
	it('holds an entry for every value and action kind of the proto, and no other', () => {
		expect(Object.keys(valueKinds).sort()).toEqual(protoKinds(APLValue, 'value').sort());
		expect(Object.keys(actionKinds).sort()).toEqual(protoKinds(APLAction, 'action').sort());
	});

	it('offers every value kind the sim reads, and none it does not', () => {
		const offered = anywhere((player, isPrepull) => valueKindOptions(player, isPrepull, true));
		const hidden = protoKinds(APLValue, 'value').filter(kind => !offered.has(kind));
		expect(hidden.sort()).toEqual(unread(protoKinds(APLValue, 'value'), readBySim('APLValue')));
		expect(hidden).toEqual([
			'currentGenericResource',
			'currentLunarEnergy',
			'currentSolarEnergy',
			'dotCritPercentIncrease',
			'druidCurrentEclipsePhase',
			'frontOfTarget',
			'protectionPaladinDamageTakenLastGlobal',
		]);
	});

	it('offers every action kind the sim reads but the ones no player writes', () => {
		const offered = anywhere(actionKindOptions);
		const hidden = protoKinds(APLAction, 'action').filter(kind => !offered.has(kind));
		// The simple rotations write the first two, the sim itself the third.
		const generated = ['bearOptimalRotationAction', 'catOptimalRotationAction', 'customRotation'];
		expect(hidden.sort()).toEqual([...generated, ...unread(protoKinds(APLAction, 'action'), readBySim('APLAction'))].sort());
	});
});
