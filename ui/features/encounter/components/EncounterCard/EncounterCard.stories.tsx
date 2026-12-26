import { Encounter as EncounterProto, MobType, SpellSchool, Stat, Target as TargetProto, TargetInput } from '@generated/proto/common';
import { ENCOUNTER_DEFAULTS } from '@sim/constants/encounter';
import { Stats } from '@sim/proto/stats';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeDynamicBossTarget } from '@testing/storybook/fixtures/encounter';

import { EncounterCard } from './EncounterCard';

const BOSS_STATS = Stats.fromMap({ [Stat.StatHealth]: 4_892_190, [Stat.StatArmor]: 7685, [Stat.StatAttackPower]: 320 }).asProtoArray();

const boss = (id: number, name: string, targetInputs: Array<TargetInput> = []) =>
	TargetProto.create({
		id,
		name,
		level: 73,
		mobType: MobType.MobTypeUnknown,
		tankIndex: 0,
		stats: BOSS_STATS,
		spellSchool: SpellSchool.SpellSchoolPhysical,
		swingSpeed: 2,
		minBaseDamage: 2601,
		damageSpread: 0.5,
		parryHaste: true,
		canCrush: true,
		targetInputs,
	});

const DYNAMIC_BOSS_INPUTS = makeDynamicBossTarget().targetInputs;

const DYNAMIC_ADD = TargetProto.create({
	id: 99998,
	name: 'Dynamic Add',
	level: 73,
	mobType: MobType.MobTypeUnknown,
	tankIndex: 1,
	stats: Stats.fromMap({ [Stat.StatArmor]: 6193, [Stat.StatAttackPower]: 320 }).asProtoArray(),
	spellSchool: SpellSchool.SpellSchoolPhysical,
	swingSpeed: 1.5,
	minBaseDamage: 5240,
	damageSpread: 0.4,
});

const meta = {
	title: 'Features/Encounter/EncounterCard',
	component: EncounterCard,
	tags: ['autodocs'],
	args: {
		name: 'Raid Target',
		source: 'preset',
		encounter: EncounterProto.create({ ...ENCOUNTER_DEFAULTS, targets: [boss(31146, 'Raid Target')] }),
	},
	argTypes: { encounter: { control: false } },
	// The tooltip that shows the card draws its frame.
	decorators: [
		Story => (
			<div className="inline-block border border-surface-border bg-overlay">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof EncounterCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RaidTarget: Story = {};

/** The boss carries the adds' inputs on a line under its row, the add has none. */
export const DynamicAdds: Story = {
	args: {
		name: 'Dynamic Adds',
		encounter: EncounterProto.create({ ...ENCOUNTER_DEFAULTS, targets: [boss(99999, 'Dynamic Boss', DYNAMIC_BOSS_INPUTS), DYNAMIC_ADD] }),
	},
};

/** As a tank sees it: the table adds each target's swing speed and damage. */
export const DynamicAddsForTank: Story = {
	args: { ...DynamicAdds.args, showAttacks: true },
};

/** Two targets of different mob types: a chip for each mob type, and one for each flag any target has. */
export const MixedTargets: Story = {
	args: {
		name: 'Two Bosses',
		encounter: EncounterProto.create({
			...ENCOUNTER_DEFAULTS,
			targets: [
				TargetProto.create({ ...boss(99997, 'Nightbane'), mobType: MobType.MobTypeDragonkin }),
				TargetProto.create({ ...DYNAMIC_ADD, name: 'Demon', mobType: MobType.MobTypeDemon, dualWield: true }),
			],
		}),
	},
};

/** A long name wraps inside the card, and an untanked target gets no tank chip. */
export const LongName: Story = {
	args: {
		name: "Raid/Tempest Keep/Kael'thas Sunstrider and his Advisors",
		encounter: EncounterProto.create({
			...ENCOUNTER_DEFAULTS,
			targets: [
				boss(99996, "Kael'thas Sunstrider, Lord of the Blood Elves of Tempest Keep", DYNAMIC_BOSS_INPUTS),
				TargetProto.create({ ...DYNAMIC_ADD, name: 'Thaladred the Darkener', tankIndex: -1 }),
			],
		}),
	},
};

/** A saved encounter with no targets: no target rows and no mob type. */
export const NoTargets: Story = {
	args: { name: 'Empty', source: 'saved', encounter: EncounterProto.create({ ...ENCOUNTER_DEFAULTS, targets: [] }) },
};

/** The current encounter is neither a preset nor saved, so its card has no badge. */
export const CurrentEncounter: Story = { args: { name: 'Current encounter', source: undefined } };
