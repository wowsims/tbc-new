import './translated_text';

import { render } from '@testing-library/react';
import { Fragment } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

// What Google Translate does to each text node: the translation goes in front of it, in a later step it goes out.
const translate = async (root: Element) => {
	const texts: Text[] = [];
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	while (walker.nextNode()) texts.push(walker.currentNode as Text);
	for (const text of texts) {
		const font = document.createElement('font');
		font.textContent = `[${text.data}]`;
		text.before(font);
	}
	for (const text of texts) text.remove();
	await settle();
};

const settle = () => new Promise(resolve => setTimeout(resolve));

const Dps = ({ dps, label }: { dps: number; label?: boolean }) => (
	<p>
		{label && 'Damage: '}
		{dps} DPS
	</p>
);

describe('a page the browser translates', () => {
	it('shows a value that changes after the translation', async () => {
		const { container, rerender } = render(<Dps dps={1500} />);
		await translate(container);
		expect(container.textContent).toBe('[1500][ DPS]');

		rerender(<Dps dps={1700} />);
		await settle();
		expect(container.textContent).toBe('1700[ DPS]');

		await translate(container);
		rerender(<Dps dps={1900} />);
		await settle();
		expect(container.textContent).toContain('1900');
	});

	it('takes a removed text out with its translation', async () => {
		const { container, rerender } = render(<Dps dps={1500} label />);
		await translate(container);

		rerender(<Dps dps={1500} />);
		expect(container.textContent).toBe('[1500][ DPS]');
	});

	it('keeps the translation of the text a moved one stood behind', async () => {
		const Texts = ({ texts }: { texts: [string, string][] }) => (
			<p>
				{texts.map(([key, text]) => (
					<Fragment key={key}>{text}</Fragment>
				))}
			</p>
		);
		const { container, rerender } = render(
			<Texts
				texts={[
					['a', 'A1'],
					['b', 'B1'],
					['c', 'C1'],
				]}
			/>,
		);
		await translate(container);

		rerender(
			<Texts
				texts={[
					['a', 'A1'],
					['c', 'C1'],
					['b', 'B1'],
				]}
			/>,
		);
		await settle();
		rerender(
			<Texts
				texts={[
					['a', 'A1'],
					['c', 'C2'],
					['b', 'B2'],
				]}
			/>,
		);
		await settle();
		expect(container.textContent).toBe('[A1]C2B2');
	});

	it('puts a new text in front of a translated one', async () => {
		const { container, rerender } = render(<Dps dps={1500} />);
		await translate(container);

		rerender(<Dps dps={1500} label />);
		expect(container.textContent).toBe('Damage: 1500[ DPS]');
	});
});

describe('a node that is not where it is expected', () => {
	afterEach(() => document.body.replaceChildren());

	it('is no error on a page some other translator changed', () => {
		const parent = document.createElement('p');
		document.body.append(parent, document.createElement('font'));
		const added = document.createElement('b');

		expect(() => parent.removeChild(document.createTextNode('gone'))).not.toThrow();
		parent.insertBefore(added, document.createTextNode('gone'));
		expect(parent.lastChild).toBe(added);
	});

	it('is an error on any other page', () => {
		const parent = document.createElement('p');

		expect(() => parent.removeChild(document.createTextNode('gone'))).toThrow();
		expect(() => parent.insertBefore(document.createElement('b'), document.createTextNode('gone'))).toThrow();
	});
});
