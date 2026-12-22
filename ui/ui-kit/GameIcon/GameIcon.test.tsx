import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { GameIcon } from './GameIcon';

describe('GameIcon', () => {
	it('renders an anchor forwarding href and rel by default, and a div when asked for one', () => {
		const anchor = render(<GameIcon iconUrl="icon.jpg" href="https://wowhead/spell=1" />).container.firstElementChild!;
		expect(anchor.tagName).toBe('A');
		expect(anchor.getAttribute('href')).toBe('https://wowhead/spell=1');
		expect(anchor.getAttribute('rel')).toBe('noopener noreferrer');

		const div = render(<GameIcon as="div" iconUrl="icon.jpg" />).container.firstElementChild!;
		expect(div.tagName).toBe('DIV');
	});

	it.each(['a', 'div'] as const)('paints the background image on the %s', as => {
		const icon = render(<GameIcon as={as} iconUrl="icon.jpg" />).container.firstElementChild as HTMLElement;
		expect(icon.style.backgroundImage).toBe('url("icon.jpg")');
	});

	it('spreads the tooltip attributes onto the element, as an anchor or a div', () => {
		const anchor = render(<GameIcon iconUrl="icon.jpg" tooltip={{ 'data-spell-tooltip': '1' }} />).container.querySelector('a')!;
		expect(anchor.getAttribute('data-spell-tooltip')).toBe('1');

		const div = render(<GameIcon as="div" iconUrl="icon.jpg" tooltip={{ 'data-item-tooltip': '2' }} />).container.querySelector('div')!;
		expect(div.getAttribute('data-item-tooltip')).toBe('2');
	});

	it('writes no tooltip attributes without them', () => {
		const icon = render(<GameIcon iconUrl="icon.jpg" />).container.querySelector('a')!;
		expect(icon.hasAttribute('data-spell-tooltip')).toBe(false);
	});
});
