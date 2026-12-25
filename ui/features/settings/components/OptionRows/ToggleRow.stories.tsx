import { usePlayer } from '@sim/context/SimHostContext';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { withSimHost } from '@testing/storybook/fixtures/models';
import { storyIconInput } from '@testing/storybook/fixtures/option-rows';
import { spellActionId } from '@testing/storybook/fixtures/results-views';

import { OptionGrid } from './OptionRow';
import { ToggleRow, type ToggleRowProps } from './ToggleRow';

const TRUESHOT = { actionId: spellActionId('Trueshot Aura', 27066, 'ability_trueshot'), label: 'Trueshot Aura', states: 2 };
const BLOOD_FRENZY = { actionId: spellActionId('Blood Frenzy', 29859, 'ability_warrior_bloodfrenzy'), label: 'Blood Frenzy', states: 2 };
const GIFT_OF_ARTHAS = { actionId: spellActionId('Gift of Arthas', 11374, 'spell_shadow_fingerofdeath'), label: 'Gift of Arthas', states: 2 };
const SHADOWFORM = { actionId: spellActionId('Shadowform', 15473, 'spell_shadow_shadowform'), label: 'Shadowform', states: 2 };
const INNERVATES = { actionId: spellActionId('Innervate', 29166, 'spell_nature_lightning'), label: 'Innervates', states: 11 };
const SHADOW_PRIEST = { actionId: spellActionId('Vampiric Touch', 34917, 'spell_holy_stoicism'), label: 'Vampiric Touch', states: 10000 };
const BATTLE_SHOUT = {
	actionId: spellActionId('Battle Shout', 2048, 'ability_warrior_battleshout'),
	label: 'Battle Shout',
	states: 4,
	improvedId: spellActionId('Commanding Presence', 12861, 'spell_nature_focusedmind'),
	improvedId2: spellActionId("Solarian's Sapphire", 38446, 'inv_misc_gem_sapphire_02'),
};
const MANA_SPRING = {
	actionId: spellActionId('Mana Spring Totem', 25570, 'spell_nature_manaregentotem'),
	label: 'Mana Spring Totem',
	states: 3,
	improvedId: spellActionId('Restorative Totems', 16208, 'spell_nature_manaregentotem'),
};

const StoryRow = (props: Omit<ToggleRowProps<any>, 'player'>) => <ToggleRow {...props} player={usePlayer()} />;

const meta = {
	title: 'Features/Settings/ToggleRow',
	component: StoryRow,
	tags: ['autodocs'],
	args: { config: storyIconInput(TRUESHOT, 1) },
	argTypes: { config: { control: false }, detail: { control: 'text' } },
	decorators: [
		Story => (
			<div className="w-lg max-w-full">
				<OptionGrid rows>
					<Story />
				</OptionGrid>
			</div>
		),
		withSimHost(),
	],
} satisfies Meta<typeof StoryRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const On: Story = {};

export const Off: Story = { args: { config: storyIconInput(BLOOD_FRENZY) } };

export const WithDetail: Story = { args: { config: storyIconInput(GIFT_OF_ARTHAS, 1), detail: '+10 Shadow Resistance' } };

/** A spec's own input: the help mark at the end of the box says what it is for. */
export const WithHelp: Story = {
	args: {
		config: {
			...storyIconInput(SHADOWFORM, 1),
			labelTooltip: 'Start the fight in Shadowform.',
		},
	},
};

export const Counted: Story = { args: { config: storyIconInput(INNERVATES, 2) } };

export const Disabled: Story = { args: { config: { ...storyIconInput(TRUESHOT, 1), enableWhen: () => false } } };

/** A number too large to step to is typed. */
export const Typed: Story = { args: { config: storyIconInput(SHADOW_PRIEST, 800) } };

/** A buff that a talent improves: the closed list shows the talent's icon after the name. */
export const TalentLevels: Story = { args: { config: storyIconInput(MANA_SPRING, 2) } };

/** One that a talent and then an item improves: a level for each. */
export const TalentAndItemLevels: Story = { args: { config: storyIconInput(BATTLE_SHOUT, 3) } };

/** The boxes and the lists of one section line up in its grid. */
export const Together: Story = {
	render: () => (
		<>
			<StoryRow config={storyIconInput(TRUESHOT, 1)} />
			<StoryRow config={storyIconInput(BATTLE_SHOUT, 2)} />
			<StoryRow config={storyIconInput(BLOOD_FRENZY)} />
			<StoryRow config={storyIconInput(INNERVATES, 2)} />
			<StoryRow config={storyIconInput(GIFT_OF_ARTHAS, 1)} detail="+10 Shadow Resistance" />
			<StoryRow config={storyIconInput(MANA_SPRING)} />
		</>
	),
};
