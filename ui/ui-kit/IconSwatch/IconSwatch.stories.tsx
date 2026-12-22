import type { Meta, StoryObj } from '@storybook/react-vite';
import { KEPT_TOOLTIP } from '@testing/storybook/fixtures/kept';
import { OVERWRITTEN_TOOLTIP, PARTLY_OVERWRITTEN_TOOLTIP } from '@testing/storybook/fixtures/overwritten';
import type { ResolvedIcon } from '@ui-kit/Field/types';
import { expect, within } from 'storybook/test';

import { IconSwatch } from './IconSwatch';

const ICONS = 'https://wow.zamimg.com/images/wow/icons/large';
const icon = (file: string, name: string, spellId: number): ResolvedIcon => ({
	iconUrl: `${ICONS}/${file}.jpg`,
	name,
	href: `https://www.wowhead.com/tbc/spell=${spellId}`,
});

const BATTLE_SHOUT = icon('ability_warrior_battleshout', 'Battle Shout', 2048);
const COMMANDING_PRESENCE = icon('spell_nature_focusedmind', 'Commanding Presence', 12861);
const SAPPHIRE: ResolvedIcon = {
	iconUrl: `${ICONS}/inv_misc_gem_sapphire_01.jpg`,
	name: "Solarian's Sapphire",
	href: 'https://www.wowhead.com/tbc/item=30446',
};

const meta = {
	title: 'Kit/IconSwatch',
	component: IconSwatch,
	tags: ['autodocs'],
	args: {
		icon: BATTLE_SHOUT,
		href: BATTLE_SHOUT.href,
		testId: 'story-swatch',
	},
	argTypes: {
		icon: { control: false },
		badges: { control: false },
		active: { control: 'boolean' },
		disabled: { control: 'boolean' },
		text: { control: 'text' },
		keptTooltip: { control: 'text' },
		overwrittenTooltip: { control: 'text' },
		overwrittenPartly: { control: 'boolean' },
	},
} satisfies Meta<typeof IconSwatch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {
	play: async ({ canvasElement }) => {
		const swatch = within(canvasElement).getByTestId('story-swatch');
		await expect(swatch.tagName).toBe('A');
		await expect(swatch.getAttribute('href')).toBe(BATTLE_SHOUT.href);
	},
};
export const Active: Story = { args: { active: true } };
export const WithText: Story = { args: { active: true, text: '4' } };
export const WithBadges: Story = {
	args: {
		active: true,
		badges: (
			<>
				<IconSwatch icon={COMMANDING_PRESENCE} href={COMMANDING_PRESENCE.href} active className="absolute right-0 bottom-0 size-4 min-w-4" />
				<IconSwatch icon={SAPPHIRE} href={SAPPHIRE.href} className="absolute bottom-0 left-px size-4 min-w-4 border-gray-600 grayscale" />
			</>
		),
	},
	play: async ({ canvasElement }) => {
		const swatch = within(canvasElement).getByTestId('story-swatch');
		await expect(swatch.parentElement?.querySelectorAll(':scope > a')).toHaveLength(3);
		await expect(canvasElement.querySelectorAll('a a')).toHaveLength(0);
	},
};
export const Kept: Story = {
	args: { active: true, keptTooltip: KEPT_TOOLTIP },
	play: async ({ canvasElement }) => {
		const swatch = within(canvasElement).getByTestId('story-swatch');
		const badge = within(canvasElement).getByTestId('icon-swatch-kept');
		await expect(badge.parentElement).toBe(swatch.parentElement);
		await expect(swatch.hasAttribute('data-tooltip-id')).toBe(false);
		await expect(badge.getAttribute('data-tooltip-content')).toBe(KEPT_TOOLTIP);
	},
};
export const KeptWithBadges: Story = {
	args: { ...WithBadges.args, keptTooltip: KEPT_TOOLTIP },
};
export const Overwritten: Story = {
	args: { active: true, overwrittenTooltip: OVERWRITTEN_TOOLTIP },
	play: async ({ canvasElement }) => {
		const swatch = within(canvasElement).getByTestId('story-swatch');
		const badge = within(canvasElement).getByTestId('icon-swatch-overwritten');
		await expect(badge.parentElement).toBe(swatch.parentElement);
		await expect(swatch.parentElement?.hasAttribute('data-overwritten')).toBe(true);
		await expect(badge.getAttribute('data-tooltip-content')).toBe(OVERWRITTEN_TOOLTIP);
	},
};
/** The selection still adds something: the badge shows and the swatch stays lit. */
export const PartlyOverwritten: Story = {
	args: { active: true, overwrittenTooltip: PARTLY_OVERWRITTEN_TOOLTIP, overwrittenPartly: true },
	play: async ({ canvasElement }) => {
		const swatch = within(canvasElement).getByTestId('story-swatch');
		const badge = within(canvasElement).getByTestId('icon-swatch-overwritten');
		await expect(swatch.parentElement?.hasAttribute('data-overwritten')).toBe(false);
		await expect(badge.getAttribute('data-tooltip-content')).toBe(PARTLY_OVERWRITTEN_TOOLTIP);
	},
};
export const KeptAndOverwritten: Story = {
	args: { active: true, keptTooltip: KEPT_TOOLTIP, overwrittenTooltip: OVERWRITTEN_TOOLTIP },
};
