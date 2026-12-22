import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DEFINITIONS, iconDefinition } from './definitions';
import { Icon } from './Icon';
import type { IconName } from './types';

const el = (c: HTMLElement) => c.querySelector('svg')!;

describe('Icon', () => {
	it('falls back to solid for a name FontAwesome Free has no regular glyph for', () => {
		expect(iconDefinition('ban', 'regular')).toBe(iconDefinition('ban', 'solid'));
		expect(iconDefinition('star', 'regular')).not.toBe(iconDefinition('star', 'solid'));
	});

	it.each(Object.keys(DEFINITIONS) as IconName[])('renders %s from a definition, canonically named', name => {
		const definition = iconDefinition(name, 'solid');
		expect(definition).toBeDefined();
		expect(definition.iconName).toBe(name);
		expect(el(render(<Icon name={name} />).container).dataset.icon).toBe(name);
	});

	it('maps a style to its FontAwesome family', () => {
		expect(el(render(<Icon name="circle-question" />).container).dataset.prefix).toBe('fas');
		expect(el(render(<Icon name="circle-question" style="regular" />).container).dataset.prefix).toBe('far');
		expect(el(render(<Icon name="github" style="brands" />).container).dataset.prefix).toBe('fab');
	});

	// The size classes and Icon.css's line box both hang off these two.
	it('puts its size on the svg as a class and as data-size', () => {
		const svg = el(render(<Icon name="spinner" size="2xl" />).container);
		expect(svg.classList.contains('fa-2xl')).toBe(true);
		expect(svg.dataset.size).toBe('2xl');
	});

	it('is as wide as its glyph unless it asks for the fixed width', () => {
		expect(el(render(<Icon name="star" />).container).classList.contains('fa-width-auto')).toBe(true);
		expect(el(render(<Icon name="star" fixedWidth />).container).classList.contains('fa-fw')).toBe(true);
	});

	it('is hidden from assistive tech unless it carries a title, which names it', () => {
		expect(el(render(<Icon name="xmark" />).container).getAttribute('aria-hidden')).toBe('true');
		const titled = el(render(<Icon name="xmark" title="Close" />).container);
		expect(titled.getAttribute('aria-hidden')).not.toBe('true');
		expect(titled.getAttribute('aria-label')).toBe('Close');
	});

	// BonusStatsLink anchors a tooltip on the icon itself; a dropped attribute fails silently.
	it('passes an unknown attribute through, so it can anchor its own tooltip', () => {
		const svg = el(render(<Icon name="circle-question" data-tooltip-id="bonus-str" />).container);
		expect(svg.getAttribute('data-tooltip-id')).toBe('bonus-str');
	});
});
