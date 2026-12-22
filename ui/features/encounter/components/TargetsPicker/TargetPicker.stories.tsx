import type { Meta, StoryObj } from '@storybook/react-vite';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { ChoiceField } from '@ui-kit/ChoiceField';
import { FieldGrid } from '@ui-kit/FieldGrid';
import { NumberField } from '@ui-kit/TextField';
import { fn } from 'storybook/test';

import { TargetPickerView } from './TargetPicker';

const select = (id: string, label: string, names: string[]) => (
	<ChoiceField id={id} label={label} options={names.map((name, value) => ({ value, label: name }))} value={0} onChange={fn()} />
);

const number = (id: string, label: string, value: number, float = false) => <NumberField id={id} label={label} value={value} float={float} onChange={fn()} />;

const IDENTITY = (
	<>
		{select('story-target-npc', 'NPC', ['Custom', 'Illidan Stormrage', 'Gruul the Dragonkiller'])}
		{select('story-target-ai', 'AI', ['None'])}
		{select('story-target-mob-type', 'Mob Type', ['Demon', 'Dragonkin', 'Elemental', 'Humanoid'])}
		{select('story-target-level', 'Level', ['73', '72', '71', '70'])}
	</>
);

const INPUTS = (
	<FieldGrid columns={2}>
		{number('story-target-respawn', 'Add(s) respawn time', 10, true)}
		{number('story-target-lifetime', 'Add(s) lifetime', 20, true)}
	</FieldGrid>
);

const IDENTITY_FLAGS = (
	<>
		<BooleanPicker id="story-target-bleed-immune" label="Immune to Bleeds" layout="inline" size="xs" reverse value={false} onChange={fn()} />
		<BooleanPicker id="story-target-apply-debuffs" label="Apply debuffs to adds" layout="inline" size="xs" reverse value onChange={fn()} />
	</>
);

const DEFENSES = (
	<>
		{number('story-target-health', 'Health', 4892190)}
		{number('story-target-armor', 'Armor', 7685)}
	</>
);

const RESISTANCES = <>{['Arcane', 'Fire', 'Frost', 'Nature', 'Shadow'].map(school => number(`story-target-${school.toLowerCase()}-resistance`, school, 0))}</>;

const ATTACKS = (
	<>
		{number('story-target-swing-speed', 'Swing Speed', 2, true)}
		{number('story-target-min-base-damage', 'Min Base Damage', 4192)}
		{select('story-target-spell-school', 'Spell School', ['Physical', 'Fire', 'Shadow'])}
	</>
);

const ATTACK_FLAGS = (
	<>
		<BooleanPicker id="story-target-dual-wield" label="Dual Wield" layout="inline" size="xs" reverse value={false} onChange={fn()} />
		<BooleanPicker id="story-target-parry-haste" label="Parry Haste" layout="inline" size="xs" reverse value onChange={fn()} />
	</>
);

const meta = {
	title: 'Features/Encounter/TargetsPicker/Components/TargetPicker',
	component: TargetPickerView,
	tags: ['autodocs'],
	args: {
		identity: IDENTITY,
		inputs: INPUTS,
		identityFlags: IDENTITY_FLAGS,
		defenses: DEFENSES,
		resistances: RESISTANCES,
		attacks: ATTACKS,
		attackFlags: ATTACK_FLAGS,
	},
	argTypes: {
		identity: { control: false },
		inputs: { control: false },
		identityFlags: { control: false },
		defenses: { control: false },
		resistances: { control: false },
		attacks: { control: false },
		attackFlags: { control: false },
	},
} satisfies Meta<typeof TargetPickerView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Without threat metrics the Attacks group is left out and the other two share the width. */
export const Default: Story = { args: { attacks: undefined, attackFlags: undefined } };

export const ThreatMetrics: Story = {};
