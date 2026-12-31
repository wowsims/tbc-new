import type { Meta, StoryObj } from '@storybook/react-vite';
import { GameIcon } from '@ui-kit/GameIcon';
import { InfoCard } from '@ui-kit/InfoCard';
import { expect, userEvent, within } from 'storybook/test';

import { IndexedTooltip } from './IndexedTooltip';
import { LocaleHtml as LocaleHtmlContent } from './LocaleHtml';
import { Tooltip, type TooltipPlace } from './Tooltip';
import { tooltipAnchorProps } from './utils';

const PLACES: Array<TooltipPlace> = ['top', 'right', 'bottom', 'bottom-end', 'left'];
const PADDINGS = [true, false];

const ANCHOR = 'border border-primary px-4 py-2 text-white';

const ICONS = 'https://wow.zamimg.com/images/wow/icons/large';
const LINKED_ANCHORS = [
	{ name: 'Summon Water Elemental', icon: 'spell_frost_summonwaterelemental_2', href: 'https://wowhead.com/tbc/spell=31687' },
	{ name: 'Improved Revenge', icon: 'ability_warrior_revenge', href: 'https://wowhead.com/tbc/spell=12797' },
	{ name: 'Felsteel Gloves', icon: 'inv_gauntlets_29', href: 'https://wowhead.com/tbc/item=23517' },
];

const meta = {
	title: 'Kit/Tooltip',
	component: Tooltip,
	tags: ['autodocs'],
	args: {
		id: 'tooltip-story',
		content: 'Reforge to hit cap.',
	},
	argTypes: {
		place: { control: 'select', options: [...PLACES, 'beside'] },
		maxWidth: { control: 'text' },
		content: { control: 'text' },
		render: { control: false },
	},
	render: args => (
		<div className="p-24">
			<button type="button" className={ANCHOR} {...tooltipAnchorProps(args.id)}>
				Hover me
			</button>
			<Tooltip {...args} />
		</div>
	),
} satisfies Meta<typeof Tooltip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Places: Story = {
	render: args => (
		<div className="grid grid-cols-5 gap-24 p-24">
			{PADDINGS.flatMap(padded =>
				PLACES.map(place => {
					const id = `tooltip-story-${place}-${padded ? 'padded' : 'unpadded'}`;
					return (
						<div key={id}>
							<button type="button" className={ANCHOR} {...tooltipAnchorProps(id)}>
								{place} {padded ? 'padded' : 'unpadded'}
							</button>
							<Tooltip {...args} id={id} place={place} padded={padded} />
						</div>
					);
				}),
			)}
		</div>
	),
};

export const Clickable: Story = {
	args: {
		clickable: true,
		content: (
			<span>
				Stays open under the pointer, so this{' '}
				<a href="#tooltip-link" className="text-link">
					link
				</a>{' '}
				can be reached.
			</span>
		),
	},
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByRole('button', { name: 'Hover me' }));
		const tooltip = await within(canvasElement).findByRole('tooltip');
		await expect(canvasElement.querySelector('[data-testid="storybook-portal"]')?.contains(tooltip)).toBe(true);
		await expect(within(tooltip).getByRole('link', { name: 'link' })).toBeTruthy();
	},
};

export const Padded: Story = {
	args: { padded: true },
};

export const Unpadded: Story = {
	args: { padded: false },
};

export const LocaleHtml: Story = {
	args: {
		content: <LocaleHtmlContent html="Increases <strong>haste</strong> by <em>5%</em> for 10 sec." />,
	},
};

/** Two rows of icons that link to their pages. The tooltip opens beside the icon, level with its top, and closes when the pointer leaves the icon. Without hover, a tap opens it and its link can be tapped. */
export const CarriesLink: Story = {
	args: {
		id: 'tooltip-story-linked',
		anchorSelect: 'a[href^="https://wowhead.com/tbc/"]',
		carriesLink: true,
		place: 'beside',
		maxWidth: 'none',
		content: undefined,
	},
	render: args => (
		<div className="flex flex-col items-start gap-2 p-24">
			{[0, 1].map(row => (
				<div key={row} className="flex gap-2">
					{LINKED_ANCHORS.map(anchor => (
						<GameIcon
							key={anchor.name}
							href={anchor.href}
							label={anchor.name}
							className="size-10 border border-border"
							iconUrl={`${ICONS}/${anchor.icon}.jpg`}
						/>
					))}
				</div>
			))}
			<Tooltip
				{...args}
				render={({ activeAnchor }) => {
					const anchor = LINKED_ANCHORS.find(({ href }) => href === activeAnchor?.getAttribute('href'));
					return anchor ? (
						<InfoCard>
							<InfoCard.Header title={anchor.name} />
							<InfoCard.Section>
								<a href={anchor.href}>Wowhead</a>
							</InfoCard.Section>
						</InfoCard>
					) : null;
				}}
			/>
		</div>
	),
};

const SPELLS = [
	{ name: 'Fireball', school: 'Fire' },
	{ name: 'Frostbolt', school: 'Frost' },
];

/**
 * `IndexedTooltip`: one tooltip serves every anchor and renders a card for the item the hovered anchor indexes. The last
 * anchor indexes nothing, so its own text shows.
 */
export const Indexed: Story = {
	render: () => (
		<div className="flex gap-4 p-24">
			{SPELLS.map((spell, index) => (
				<button key={spell.name} type="button" className={ANCHOR} data-item-index={index} {...tooltipAnchorProps('tooltip-story-indexed')}>
					{spell.name}
				</button>
			))}
			<button type="button" className={ANCHOR} {...tooltipAnchorProps('tooltip-story-indexed', 'Plain <strong>text</strong>')}>
				Plain
			</button>
			<IndexedTooltip
				id="tooltip-story-indexed"
				items={SPELLS}
				indexAttribute="data-item-index"
				renderItem={spell => (
					<div className="border border-surface-border bg-overlay p-2 text-xs">
						{spell.name}: {spell.school}
					</div>
				)}
			/>
		</div>
	),
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByRole('button', { name: 'Frostbolt' }));
		await expect((await within(canvasElement).findByRole('tooltip')).textContent).toBe('Frostbolt: Frost');
	},
};
