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
});
