import { SimpleRotationInputs } from '@features/apl/components/SimpleRotationInputs';
import { consumeConfigs } from '@features/settings/components/ConsumesPicker/utils';
import { actionPickerConfig } from '@features/settings/components/CooldownsPicker/utils';
import * as BuffDebuffInputs from '@features/settings/model/buffs_debuffs';
import * as ConsumablesInputs from '@features/settings/model/consumables';
import { relevantStatOptions } from '@features/settings/model/stat_options';
import { Cooldowns, EquipmentSpec, PartyBuffs, Profession, Race, type Spec, Stat } from '@generated/proto/common';
import { IndividualSimSettings } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import { ActionId } from '@sim/proto/action_id';
import { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import { CONJURED_CONFIG, relevantConsumableOptions } from '@sim/settings/conjured';
import { Sim } from '@sim/sim';
import { registerSpecConfig, type SpecDefinition } from '@sim/spec_config';
import { getEnumValues } from '@sim/utils/collections';
import {
	booleanShown,
	choiceShown,
	chooseOption,
	counterText,
	drawIconInput,
	drawInput,
	enumTrigger,
	iconAnchor,
	iconInputs,
	improvedBadge,
	isEnumTrigger,
	numberShown,
	openEnumMenu,
	pickedText,
	toggleBoolean,
	typeNumber,
} from '@testing/input_pickers';
import { memoryEnv } from '@testing/sim/memory_env';
import { loadRealDatabase } from '@testing/sim/real_database';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The addon importer asks GitHub for its version as the module loads.
vi.hoisted(() => {
	(globalThis as unknown as { fetch: unknown }).fetch = () => Promise.reject(new Error('offline'));
});

import { SimHostObject } from './individual_sim_ui';
import { SettingsTabBody } from './tabs/SettingsTabBody';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());
vi.mock('../tracking/utils', () => ({ trackPageView: () => {}, trackEvent: () => {} }));
// The Upgrades tab prices its batch on every write, which no input here looks at.
vi.mock('@features/bulk/model/init', () => ({ initBulk: () => {} }));
vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key, language: 'en' } }));

// Records what every settings input writes and shows: each picker is drawn on a real player and clicked through all
// its states, and then the race, professions, gear and so on are changed under it and put back. The record is the
// file beside this test.

const specs = import.meta.glob<{ default: SpecDefinition<any> }>('../specs/*/*/spec.ts');

const buildHost = async (path: string) => {
	const def = (await specs[path]()).default;
	registerSpecConfig(def.spec, def);
	const sim = new Sim({ env: memoryEnv(), storedItems: EquipmentSpec.create() });
	// Every write asks for the character's stats, and packing that request takes most of a click's time.
	vi.spyOn(sim, 'updateCharacterStats').mockResolvedValue(undefined);
	const player = new Player(PlayerSpecs.fromProto(def.spec as Spec), sim);
	sim.raid.setPlayer(0, player);
	const host = new SimHostObject({ root: document.body }, player, { ...def, otherInputs: { ...def.otherInputs } } as SpecDefinition<any>);
	await act(() => sim.waitForInit());
	return host;
};

type Host = Awaited<ReturnType<typeof buildHost>>;
type State = Map<string, string>;

const flatten = (value: unknown, path: string, into: State) => {
	if (value && typeof value === 'object') {
		for (const [key, child] of Object.entries(value)) flatten(child, path ? `${path}.${key}` : key, into);
	} else if (value !== undefined) {
		into.set(path, JSON.stringify(value));
	}
};

const stateOf = (host: Host): State => {
	const { player } = host;
	const state: State = new Map();
	flatten(IndividualSimSettings.toJson(host.toProto()), '', state);
	// The same rotation as fields, so that a change names the one it made.
	state.delete('player.rotation.simple.specRotationJson');
	flatten(player.getSimpleRotation(), 'simpleRotation', state);
	flatten(Cooldowns.toJson(player.getSimpleCooldowns()), 'cooldowns', state);
	return state;
};

const changes = (before: State, after: State): Array<string> =>
	[...new Set([...before.keys(), ...after.keys()])]
		.filter(key => before.get(key) !== after.get(key))
		.sort()
		.map(key => `${key}: ${before.get(key) ?? 'unset'} -> ${after.get(key) ?? 'unset'}`);

interface Input {
	name: string;
	config: any;
}

const nameOf = (config: any): string => config.label || config.id || config.actionId?.toString() || config.tooltip || '';

const named = (group: string, configs: ReadonlyArray<any>): Array<Input> =>
	configs.map((config, index) => ({ name: `${group}.${index} ${nameOf(config)}`.trim(), config }));

const specInputs = ({ individualConfig: config }: Host): Array<Input> => [
	...named('playerIcon', config.playerIconInputs),
	...named('player', config.playerInputs?.inputs ?? []),
	...named('petConsume', config.petConsumeInputs ?? []),
	...named('rotationIcon', config.rotationIconInputs ?? []),
	...named('rotation', config.rotationInputs?.inputs ?? []),
	...named('other', config.otherInputs.inputs),
	...(config.sections ?? []).flatMap(section => [
		...named(`${section.id}.icon`, section.iconInputs ?? []),
		...named(`${section.id}.input`, section.inputs ?? []),
	]),
];

const modelInputs = (host: Host): Array<Input> => {
	const { individualConfig: config, player, sim } = host;
	const consumables = consumeConfigs(
		player,
		sim.db,
		[...(config.consumableStats ?? []), ...config.epStats],
		ConsumablesInputs.conjuredStatOptionsFrom(relevantConsumableOptions(CONJURED_CONFIG, config)),
		relevantStatOptions(ConsumablesInputs.EXPLOSIVE_CONFIG, host),
		ConsumablesInputs.IMBUE_CONFIG_MH,
		ConsumablesInputs.IMBUE_CONFIG_OH,
		ConsumablesInputs.DRUMS_CONFIG,
	);
	const toggles = Object.entries(ConsumablesInputs).filter(([, value]) => (value as { type?: string }).type === 'icon');
	return [
		...named(
			'buffs',
			BuffDebuffInputs.BUFFS_CONFIG.map(option => option.config),
		),
		...named(
			'partyBuffs',
			BuffDebuffInputs.PARTY_BUFFS_CONFIG.map(option => option.config),
		),
		...named(
			'debuffs',
			BuffDebuffInputs.DEBUFFS_CONFIG.map(option => option.config),
		),
		...Object.entries(consumables).map(([name, input]) => ({ name: `consumes.${name}`, config: input })),
		...toggles.map(([name, input]) => ({ name: `consumes.${name}`, config: input })),
	];
};

const cooldownInputs = (): Array<Input> => {
	const available = [ActionId.fromSpellId(12292), ActionId.fromSpellId(1719), ActionId.fromItemId(29383)];
	return [0, 1].map(index => ({ name: `cooldowns.${index}`, config: { ...actionPickerConfig(available, index), type: 'iconEnum' } }));
};

interface Flip {
	name: string;
	on: () => void;
	off: () => void;
}

const flipsOf = (host: Host, inputs: ReadonlyArray<Input>): Array<Flip> => {
	const { player } = host;
	const race = player.getRace();
	const professions = [player.getProfession1(), player.getProfession2()];
	const talents = player.getTalentsString();
	const gear = player.getGear();
	const weights = player.getEpWeights();
	const windfury = (windfuryTotem: number) => {
		const party = player.getParty()!;
		party.setBuffs(PartyBuffs.create({ ...party.getBuffs(), windfuryTotem }));
	};
	return [
		...[Race.RaceHuman, Race.RaceDraenei, Race.RaceOrc, Race.RaceBloodElf].map(next => ({
			name: Race[next],
			on: () => player.setRace(next),
			off: () => player.setRace(race),
		})),
		{ name: 'no professions', on: () => player.setProfessions([]), off: () => player.setProfessions(professions) },
		{ name: 'windfury', on: () => windfury(2), off: () => windfury(0) },
		{ name: 'no stat weights', on: () => player.setEpWeights(new Stats()), off: () => player.setEpWeights(weights) },
		{
			name: 'no item swap',
			on: () => player.itemSwapSettings.setEnableItemSwap(false),
			off: () => player.itemSwapSettings.setEnableItemSwap(true),
		},
		{ name: 'no talents', on: () => player.setTalentsString(''), off: () => player.setTalentsString(talents) },
		{ name: 'no gear', on: () => player.setGear(new Gear({})), off: () => player.setGear(gear) },
		...inputs
			.filter(({ config }) => config.type === 'enum')
			.flatMap(({ name, config }) => {
				const original = config.getValue(player);
				return config.values
					.filter(({ value }: { value: number }) => value !== original)
					.map(({ value }: { value: number }) => ({
						name: `${name} = ${value}`,
						on: () => config.setValue(player, value),
						off: () => config.setValue(player, original),
					}));
			}),
	];
};

const iconOf = (element: HTMLElement) => element.style.backgroundImage.replace(/^url\(['"]?|['"]?\)$/g, '');
const linkOf = (element: HTMLElement) => [iconOf(element), element.getAttribute('href') ?? ''].filter(Boolean).join(' ') || 'blank';
const lit = (element: HTMLElement | null) => (element ? (element.hasAttribute('data-active') ? 'lit' : 'grey') : 'none');

const MAX_CYCLE = 12;

class Recorder {
	readonly lines: Array<string> = [];
	private readonly base: IndividualSimSettings;
	private last: State;
	private container!: HTMLElement;

	constructor(
		private readonly host: Host,
		private readonly flips: Array<Flip>,
	) {
		this.base = host.toProto();
		this.last = stateOf(host);
	}

	private noise = new Map<string, [Set<string>, Set<string>]>();

	private async act(change: () => void | Promise<void>): Promise<Array<string>> {
		await act(async () => change());
		const next = stateOf(this.host);
		const changed = changes(this.last, next);
		this.last = next;
		return changed;
	}

	async measureFlips() {
		const keys = (changed: Array<string>) => new Set(changed.map(line => line.split(': ')[0]));
		for (const flip of this.flips) this.noise.set(flip.name, [keys(await this.act(flip.on)), keys(await this.act(flip.off))]);
	}

	private draw(config: any) {
		cleanup();
		const isIcon = config.type === 'icon' || config.type === 'iconEnum';
		const ui = isIcon ? drawIconInput(this.host.player, config) : drawInput(config);
		this.container = render(<SimHostProvider host={this.host}>{ui}</SimHostProvider>).container;
	}

	private shown(config: any): boolean {
		if (config.type === 'icon') return !!iconAnchor(this.container);
		if (config.type === 'iconEnum') return !!enumTrigger(this.container);
		return !!this.container.querySelector('input, select, [role="checkbox"], [role="combobox"]');
	}

	private look(config: any): string {
		if (!this.shown(config)) return 'hidden';
		const box = this.container;
		switch (config.type) {
			case 'icon': {
				const badges = config.improvedId ? ` ${lit(improvedBadge(box, 1))}` + (config.improvedId2 ? ` ${lit(improvedBadge(box, 2))}` : '') : '';
				return `${lit(iconAnchor(box))}${badges}${counterText(box) && ` "${counterText(box)}"`}`;
			}
			case 'iconEnum':
				return `${lit(enumTrigger(box))} ${linkOf(enumTrigger(box)!)}${pickedText(box) && ` "${pickedText(box)}"`}`;
			case 'number':
				return `"${numberShown(box)}"`;
			case 'boolean':
				return booleanShown(box);
			default:
				return choiceShown(box);
		}
	}

	private note(config: any, action: string, changed: Array<string>) {
		this.lines.push(
			`  ${action}: ${this.look(config)}; ${JSON.stringify(config.getValue(this.host.player))}${changed.map(line => `\n    ${line}`).join('')}`,
		);
	}

	private async clickThrough(config: any) {
		const left = (element: HTMLElement) => () => void fireEvent.click(element);
		const right = (element: HTMLElement) => () => void fireEvent.mouseDown(element, { button: 2 });
		switch (config.type) {
			case 'icon': {
				const anchor = () => iconAnchor(this.container)!;
				this.lines.push(`  link: ${linkOf(anchor())}`);
				for (const n of [1, 2] as const) {
					const badge = improvedBadge(this.container, n);
					if (badge) this.lines.push(`  badge ${n}: ${linkOf(badge)}`);
				}
				const long = config.states > MAX_CYCLE || config.states === 0;
				const steps = long ? 4 : config.states;
				for (let i = 0; i < steps; i++) this.note(config, 'left', await this.act(left(anchor())));
				for (let i = 0; i < steps; i++) this.note(config, 'right', await this.act(right(anchor())));
				if (long) {
					while (Number(config.getValue(this.host.player)) > 0) await this.act(right(anchor()));
					this.note(config, 'right at zero', await this.act(right(anchor())));
					this.note(config, 'left at the top', await this.act(left(anchor())));
				}
				for (const n of [1, 2] as const) {
					if (!improvedBadge(this.container, n)) continue;
					this.note(config, `left on badge ${n}`, await this.act(left(improvedBadge(this.container, n)!)));
					this.note(config, `right on badge ${n}`, await this.act(right(improvedBadge(this.container, n)!)));
				}
				break;
			}
			case 'iconEnum': {
				const count = (await openEnumMenu(enumTrigger(this.container)!)).length;
				for (let i = 0; i <= count; i++) {
					const option = (await openEnumMenu(enumTrigger(this.container)!))[i % count];
					await act(async () => {});
					this.note(config, `pick ${linkOf(option)}`, await this.act(left(option)));
				}
				break;
			}
			case 'number':
				for (const text of ['7', '34', '', String(config.getValue(this.host.player))]) {
					const before = this.last;
					await typeNumber(this.container, text);
					this.last = stateOf(this.host);
					this.note(config, `type "${text}"`, changes(before, this.last));
				}
				break;
			case 'boolean':
				for (let i = 0; i < 2; i++) this.note(config, 'toggle', await this.act(() => toggleBoolean(this.container)));
				break;
			case 'enum':
				for (let i = 0; i <= config.values.length; i++) {
					const before = this.last;
					await chooseOption(this.container, i % config.values.length);
					this.last = stateOf(this.host);
					this.note(config, `choose ${i % config.values.length}`, changes(before, this.last));
				}
				break;
		}
	}

	private async flip(config: any, flip: Flip) {
		const [onNoise, offNoise] = this.noise.get(flip.name)!;
		for (const [label, change, noise] of [
			[`${flip.name}`, flip.on, onNoise],
			[`${flip.name}, back`, flip.off, offNoise],
		] as const) {
			const before = this.look(config);
			const changed = (await this.act(change)).filter(line => !noise.has(line.split(': ')[0]));
			if (changed.length || this.look(config) !== before) this.note(config, label, changed);
		}
	}

	private async reset() {
		cleanup();
		await this.act(() => this.host.fromProto(IndividualSimSettings.clone(this.base)));
	}

	async run({ name, config }: Input) {
		await this.reset();
		this.lines.push(name);
		this.draw(config);
		await act(async () => {});
		let shownBy: Flip | undefined;
		if (!this.shown(config)) {
			cleanup();
			for (const flip of this.flips) {
				await this.act(flip.on);
				this.draw(config);
				await act(async () => {});
				if (this.shown(config)) {
					shownBy = flip;
					break;
				}
				cleanup();
				await this.act(flip.off);
			}
			this.lines.push(shownBy ? `  hidden, shown by ${shownBy.name}` : '  hidden');
			if (!shownBy) return;
		}
		this.note(config, 'drawn', []);
		await this.clickThrough(config);

		// Leave a pick in the field, so that a flip which hides the input has something to clear.
		const player = this.host.player;
		if (config.type === 'icon' && !Number(config.getValue(player))) await this.act(() => void fireEvent.click(iconAnchor(this.container)!));
		if (config.type === 'iconEnum') {
			const options = await openEnumMenu(enumTrigger(this.container)!);
			await this.act(() => void fireEvent.click(options[options.length - 1]));
		}
		this.note(config, 'before the changes', []);
		for (const flip of shownBy ? [{ ...shownBy, on: shownBy.off, off: shownBy.on, name: `without ${shownBy.name}` }] : this.flips) {
			if (shownBy) this.noise.set(flip.name, [this.noise.get(shownBy.name)![1], this.noise.get(shownBy.name)![0]]);
			await this.flip(config, flip);
		}
	}
}

const record = async (host: Host, inputs: ReadonlyArray<Input>, flips: Array<Flip>) => {
	const recorder = new Recorder(host, flips);
	await recorder.measureFlips();
	for (const input of inputs) await recorder.run(input);
	return recorder.lines;
};

/** Turns on what the inputs ask for, so that as many as can be shown at once are. */
const prepare = (host: Host) =>
	act(async () => {
		const { player } = host;
		player.setProfessions([Profession.Engineering, Profession.Leatherworking]);
		player.setEpWeights((getEnumValues(Stat) as Array<Stat>).reduce((weights, stat) => weights.withStat(stat, 1), new Stats()));
		player.itemSwapSettings.setEnableItemSwap(true);
		const party = player.getParty()!;
		party.setBuffs(PartyBuffs.create({ ...party.getBuffs(), windfuryTotem: 0 }));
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

const PATHS = Object.keys(specs).sort();
const nameOfSpec = (path: string) => path.replace('../specs/', '').replace('/spec.ts', '').replace('/', '-');
const recordFile = (path: string, kind: string) => `./__snapshots__/settings_inputs/${nameOfSpec(path)}.${kind}.txt`;

// The buffs, debuffs and consumables are the same configs in every spec, and these three show all of them between them.
const MODEL_SPECS = ['warrior-dps', 'warrior-protection', 'hunter-dps'];

describe('settings inputs', () => {
	it.each(PATHS)('%s: each input alone', { timeout: 300_000 }, async path => {
		const host = await buildHost(path);
		await prepare(host);
		const own = specInputs(host);
		const inputs = MODEL_SPECS.includes(nameOfSpec(path)) ? [...own, ...modelInputs(host), ...cooldownInputs()] : own;
		const lines = await record(host, inputs, flipsOf(host, own));
		await expect(lines.join('\n') + '\n').toMatchFileSnapshot(recordFile(path, 'inputs'));
	});

	it.each(PATHS)('%s: the icons of the drawn tabs', { timeout: 300_000 }, async path => {
		const host = await buildHost(path);
		await prepare(host);
		const { container } = render(
			<SimHostProvider host={host}>
				<SettingsTabBody />
				<SimpleRotationInputs />
			</SimHostProvider>,
		);
		await act(async () => {});
		const lines: Array<string> = [];
		let last = stateOf(host);
		// Counted once: a pick may hide a later icon, which then ends the walk early on both sides alike.
		for (let index = 0; index < iconInputs(container).length; index++) {
			const icon = () => iconInputs(container)[index];
			lines.push(`${index} ${linkOf(icon())}`);
			for (let press = 0; press < 2; press++) {
				const options = isEnumTrigger(icon()) ? await openEnumMenu(icon()) : undefined;
				await act(async () => void fireEvent.click(options ? options[press === 0 ? options.length - 1 : 0] : icon()));
				const next = stateOf(host);
				lines.push(...changes(last, next).map(line => `  ${line}`));
				last = next;
			}
		}
		await expect(lines.join('\n') + '\n').toMatchFileSnapshot(recordFile(path, 'tabs'));
	});
});
