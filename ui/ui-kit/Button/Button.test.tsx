import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Button } from './Button';

describe('Button', () => {
	it('is a non-submitting button by default', () => {
		render(<Button>Simulate</Button>);
		const button = screen.getByRole('button', { name: 'Simulate' });
		// The tree has several <button>s inside forms with no type, which submit on click.
		expect(button.getAttribute('type')).toBe('button');
	});

	it('accepts an anchor only through href, and an icon-only button only with an aria-label', () => {
		const byAs = (
			// @ts-expect-error `as="a"` is not a Button prop, even with an href: `href` alone renders the anchor.
			<Button as="a" href="/x">
				Item
			</Button>
		);
		// @ts-expect-error An icon-only button has no text to announce, so `aria-label` is required.
		const unnamed = <Button iconOnly>×</Button>;
		const named = (
			<Button iconOnly aria-label="Close">
				×
			</Button>
		);
		expect([byAs, unnamed, named]).toHaveLength(3);
	});

	it('renders a label when asked, for a peer-checked radio', () => {
		render(
			<Button as="label" htmlFor="chart-view-rotation" variant="outline-primary">
				Rotation
			</Button>,
		);
		const label = screen.getByText('Rotation');
		expect(label.tagName).toBe('LABEL');
		expect(label.getAttribute('for')).toBe('chart-view-rotation');
	});

	it('adds rel to a cross-origin link without being asked', () => {
		render(
			<>
				<Button href="https://www.wowhead.com/tbc/item=1" target="_blank">
					Item
				</Button>
				<Button href="//discord.gg/p3DgvmnDCS">Discord</Button>
			</>,
		);
		screen.getAllByRole('link').forEach(link => expect(link.getAttribute('rel')).toBe('noopener noreferrer'));
	});

	it('merges an explicit rel rather than replacing it, and does not duplicate', () => {
		render(
			<Button href="https://www.wowhead.com/tbc/item=1" rel="nofollow noopener">
				Item
			</Button>,
		);
		expect(screen.getByRole('link').getAttribute('rel')).toBe('nofollow noopener noreferrer');
	});

	// Relative links stay in this document, and the non-http schemes open no browsing context.
	it('leaves relative and non-http hrefs alone', () => {
		render(
			<>
				<Button href="/tbc/warrior/arms/">Arms</Button>
				<Button href="#gear-tab">Gear</Button>
				<Button href="mailto:someone@example.com">Mail</Button>
				<Button href="javascript:void(0)">Inert</Button>
			</>,
		);
		screen.getAllByRole('link').forEach(link => expect(link.getAttribute('rel')).toBeNull());
	});
});
