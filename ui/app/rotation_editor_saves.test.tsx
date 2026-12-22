import { APLAction, APLRotation, APLRotation_Type as APLRotationType, APLValue } from '@generated/proto/apl';
import { Cooldowns, EquipmentSpec, type Spec } from '@generated/proto/common';
import type { JsonObject } from '@protobuf-ts/runtime';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import { ActionId } from '@sim/proto/action_id';
import { fromJsonLenient } from '@sim/proto/lenient_json';
import { Sim } from '@sim/sim';
import { registerSpecConfig, type SpecDefinition } from '@sim/spec_config';
import { omitDeep } from '@sim/utils/collections';
import { memoryEnv } from '@testing/sim/memory_env';
import { loadRealDatabase } from '@testing/sim/real_database';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createHash } from 'crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The addon importer asks GitHub for its version as the module loads.
vi.hoisted(() => {
	(globalThis as unknown as { fetch: unknown }).fetch = () => Promise.reject(new Error('offline'));
});

import { SimHostObject } from './individual_sim_ui';
import { RotationTabBody } from './tabs/RotationTabBody';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());
vi.mock('../tracking/utils', () => ({ trackPageView: () => {}, trackEvent: () => {} }));
vi.mock('@features/bulk/model/init', () => ({ initBulk: () => {} }));

// Records what opening a rotation in the editor and leaving it alone does to it. The editor fills the fields a saved
// rotation leaves unset while it draws them, so the record lists every field it filled, and a hash of the saved proto.

const specs = import.meta.glob<{ default: SpecDefinition<any> }>('../specs/*/*/spec.ts');
const presetFiles = import.meta.glob<{ default: any }>('../specs/*/*/apls/*.apl.json', { eager: true });
const PATHS = Object.keys(specs).sort();
const nameOfSpec = (path: string) => path.split('/').slice(2, 4).join('-');

const buildHost = async (path: string) => {
	const def = (await specs[path]()).default;
	registerSpecConfig(def.spec, def);
	const sim = new Sim({ env: memoryEnv(), storedItems: EquipmentSpec.create() });
	vi.spyOn(sim, 'updateCharacterStats').mockResolvedValue(undefined);
	const player = new Player(PlayerSpecs.fromProto(def.spec as Spec), sim);
	sim.raid.setPlayer(0, player);
	const host = new SimHostObject({ root: document.body }, player, { ...def, otherInputs: { ...def.otherInputs } } as SpecDefinition<any>);
	await act(() => sim.waitForInit());
	return host;
};

type Host = Awaited<ReturnType<typeof buildHost>>;

const flatten = (value: unknown, path = '', into = new Map<string, string>()) => {
	if (value && typeof value === 'object') {
		for (const [key, child] of Object.entries(value)) flatten(child, path ? `${path}.${key}` : key, into);
		if (!Object.keys(value).length) into.set(path, '{}');
	} else if (value !== undefined) {
		into.set(path, JSON.stringify(value));
	}
	return into;
};

const changes = (before: APLRotation, after: APLRotation): Array<string> => {
	const [a, b] = [flatten(APLRotation.toJson(before)), flatten(APLRotation.toJson(after))];
	return (
		[...new Set([...a.keys(), ...b.keys()])]
			// An empty message that gained a field shows as that field alone.
			.filter(key => a.get(key) !== b.get(key) && a.get(key) !== '{}')
			.sort()
			.map(key => `  ${key}: ${a.get(key) ?? 'unset'} -> ${b.get(key) ?? 'unset'}`)
	);
};

const saved = (rotation: APLRotation) => omitDeep(rotation, ['uuid']) as APLRotation;
const hashOf = (rotation: APLRotation) => createHash('sha256').update(APLRotation.toBinary(rotation)).digest('hex').slice(0, 16);

/** Opens every sub-tab of the editor, or the simple pane, and gives back what the player then saves. */
const openAndSave = async (host: Host, rotation: APLRotation) => {
	const { player } = host;
	player.setAplRotation(rotation);
	render(
		<SimHostProvider host={host}>
			<RotationTabBody rotationType={rotation.type} />
		</SimHostProvider>,
	);
	await act(async () => {});
	for (const tab of screen.queryAllByRole('tab')) {
		await userEvent.click(tab);
		await act(async () => {});
	}
	cleanup();
	return player.toProto().rotation!;
};

const record = async (host: Host, name: string, rotation: APLRotation) => {
	const before = saved(rotation);
	const after = await openAndSave(host, rotation);
	return [`${name} ${hashOf(after)}`, ...changes(before, after)];
};

const asApl = (rotation: APLRotation) => APLRotation.create({ ...APLRotation.clone(rotation), type: APLRotationType.TypeAPL });

/** The rotations of the spec: its preset files, its presets, and what its auto and simple generators build. */
const specRotations = (host: Host, path: string): Array<[string, APLRotation]> => {
	const { player } = host;
	const folder = path.replace('spec.ts', 'apls/');
	const resolved = (type: APLRotationType) => {
		player.modifyAplRotation(rotation => (rotation.type = type));
		return player.getResolvedAplRotation();
	};
	const list: Array<[string, APLRotation]> = Object.entries(presetFiles)
		.filter(([file]) => file.startsWith(folder))
		.map(([file, json]) => [`file ${file.slice(folder.length)}`, asApl(APLRotation.fromJson(json.default, { ignoreUnknownFields: true }))]);
	for (const preset of host.individualConfig.presets.rotations ?? []) {
		const rotation = preset.rotation.rotation;
		if (rotation) list.push([`preset ${preset.name}`, rotation.type === APLRotationType.TypeAPL ? rotation : asApl(rotation)]);
	}
	list.push(['auto', asApl(resolved(APLRotationType.TypeAuto))]);
	if (player.hasSimpleRotationGenerator()) {
		player.setSimpleCooldowns(COOLDOWNS);
		list.push(['simple', asApl(resolved(APLRotationType.TypeSimple))]);
		list.push(['simple pane', APLRotation.clone(player.aplRotation)]);
	}
	return list;
};

const COOLDOWNS = Cooldowns.create({
	hpPercentForDefensives: 0.35,
	cooldowns: [
		{ id: { rawId: { oneofKind: 'spellId', spellId: 20572 } }, timings: [5, 125.5] },
		{ id: { rawId: { oneofKind: 'itemId', itemId: 29383 } }, timings: [] },
	],
});

const spell = (spellId: number) => ({ spellId });
const val = (value: string) => ({ const: { val: value } });
const cast = (spellId: number) => ({ castSpell: { spellId: spell(spellId) } });

/** A rotation with everything a saved one can hold that the presets may not. */
const EVERYTHING: JsonObject = {
	type: 'TypeAPL',
	simple: { specRotationJson: '{}', cooldowns: Cooldowns.toJson(COOLDOWNS) },
	prepullActions: [
		{ action: cast(2457), doAtValue: val('-3s') },
		{ action: { condition: val('true'), ...cast(20572) }, doAtValue: val('-1.5s'), hide: true },
		{ action: { activateAura: { auraId: spell(20572) } } },
		{ action: { sequence: { name: 'opener', actions: [cast(1), { condition: { gcdIsReady: {} }, ...cast(2) }] } }, doAtValue: { inputDelay: {} } },
		{ action: { groupReference: { groupName: 'Burst' } }, doAtValue: val('-1s') },
	],
	priorityList: [
		{ action: { condition: { cmp: { op: 'OpLt', lhs: { remainingTime: {} }, rhs: val('20%') } }, ...cast(12292) }, notes: 'A note', hide: true },
		{ action: { condition: { isExecutePhase: { threshold: 'E25' } }, ...cast(25234) } },
		{ action: { condition: { isExecutePhase: { threshold: 'E35' } }, ...cast(25234) } },
		{ action: { condition: { currentSolarEnergy: {} }, ...cast(3) } },
		{ action: { condition: { cmp: { op: 'OpGe', lhs: { currentLunarEnergy: {} }, rhs: val('10') } }, ...cast(4) } },
		{ action: { condition: { not: { val: { druidCurrentEclipsePhase: { eclipsePhase: 'SolarPhase' } } } }, ...cast(5) } },
		{ action: { condition: { druidCurrentEclipsePhase: {} }, ...cast(6) } },
		{ action: { guardianHotwDpsRotation: { strategy: 'Hybrid' } } },
		{ action: { guardianHotwDpsRotation: {} } },
		{ action: { condition: { spellIsCasting: { spellId: spell(27209) } }, ...cast(27209) } },
		{ action: { condition: { spellIsCasting: {} }, castSpell: {} } },
		{
			action: {
				condition: {
					and: {
						vals: [
							{ variableRef: { name: 'Pooling' } },
							{ or: { vals: [{ auraIsActive: { auraId: spell(12292) } }, {}, { min: { vals: [val('1'), val('2')] } }] } },
							{ math: { op: 'OpMul', lhs: val('2'), rhs: { max: {} } } },
						],
					},
				},
				groupReference: { groupName: 'Burst', variables: [{ name: 'target', value: { variableRef: { name: 'Pooling' } } }] },
			},
		},
		{ action: { groupReference: { groupName: 'No such group', variables: [{ name: 'kept', value: { variableRef: { name: 'Pooling' } } }] } } },
		{ action: { strictSequence: { actions: [cast(7), { wait: { duration: val('1s') } }, { sequence: { name: 'inner', actions: [cast(8)] } }] } } },
		{ action: { schedule: { schedule: '0s, 30s', innerAction: { condition: { gcdIsReady: {} }, ...cast(9) } } } },
		{ action: { schedule: { innerAction: {} } } },
		{ action: {} },
		{},
	],
	groups: [
		{
			name: 'Burst',
			actions: [
				{ action: { condition: { cmp: { op: 'OpGt', lhs: { variablePlaceholder: { name: 'target' } }, rhs: val('1') } }, ...cast(10) } },
				{ action: { condition: { variablePlaceholder: { name: 'second' } }, sequence: { actions: [] } }, hide: true },
			],
			variables: [{ name: 'old', value: val('1') }],
		},
		{ name: 'Empty' },
	],
	valueVariables: [{ name: 'Pooling', value: { cmp: { op: 'OpLe', lhs: { currentMana: {} }, rhs: { variableRef: { name: 'Unset' } } } } }, { name: 'Unset' }],
};

/** One row for each value and action kind of the proto, with nothing filled in. A Schedule always holds an action, as the editor makes it. */
const everyKind = () =>
	APLRotation.create({
		type: APLRotationType.TypeAPL,
		priorityList: [
			...APLValue.fields
				.filter(field => field.oneof === 'value')
				.map(field => ({
					action: { condition: APLValue.fromJson({ [field.localName]: {} }), action: { oneofKind: 'resetSequence', resetSequence: {} } },
				})),
			...APLAction.fields
				.filter(field => field.oneof === 'action')
				.map(field => ({ action: APLAction.fromJson({ [field.localName]: field.localName === 'schedule' ? { innerAction: {} } : {} }) })),
		] as Array<any>,
	});

beforeAll(async () => {
	await loadRealDatabase();
}, 60_000);

beforeEach(() => {
	vi.spyOn(ActionId.prototype, 'fill').mockImplementation(async function (this: ActionId) {
		const id = this.itemId ? `item-${this.itemId}` : `spell-${this.spellId}`;
		return Object.assign(Object.create(ActionId.prototype), this, { name: id, iconUrl: `${id}.jpg` });
	});
});

afterEach(() => vi.restoreAllMocks());

const EXTRA_SPECS = ['druid-balance', 'warrior-dps'];

describe('what the rotation editor saves of a rotation left alone', () => {
	it.each(PATHS)('%s', { timeout: 300_000 }, async path => {
		const host = await buildHost(path);
		const lines: Array<string> = [];
		for (const [name, rotation] of specRotations(host, path)) lines.push(...(await record(host, name, rotation)));
		if (EXTRA_SPECS.includes(nameOfSpec(path))) {
			lines.push(...(await record(host, 'everything', fromJsonLenient(APLRotation, EVERYTHING))));
			lines.push(...(await record(host, 'every kind', everyKind())));
		}
		await expect(lines.join('\n') + '\n').toMatchFileSnapshot(`./__snapshots__/rotation_editor_saves/${nameOfSpec(path)}.txt`);
	});
});
