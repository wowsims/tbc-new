import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Tooltip } from './Tooltip';

const pointer = vi.hoisted(() => ({ hover: true }));
vi.mock('../../shared/pointer', () => ({ hasHover: () => pointer.hover }));

// react-tooltip mounts the tooltip about 10 ms before it marks it open. A close in that gap can land in the same render
// as the open, and then its close timer never starts and the tooltip stays mounted.
const opened = () => waitFor(() => expect(screen.getByRole('tooltip').classList.contains('react-tooltip__show')).toBe(true));

describe('Tooltip', () => {
	const Anchored = ({ content = 'Reforge to hit cap' }: { content?: string }) => (
		<>
			<button data-tooltip-id="t1">anchor</button>
			<Tooltip id="t1" content={content} />
		</>
	);

	it('leaves nothing behind when unmounted while open', async () => {
		const { unmount } = render(<Anchored />);
		fireEvent.mouseEnter(screen.getByRole('button'));
		await screen.findByText('Reforge to hit cap');

		unmount();
		expect(screen.queryByRole('tooltip')).toBeNull();
		expect(document.body.textContent).not.toContain('Reforge to hit cap');
	});

	// A picker inside a tooltip costs nothing until it is shown.
	it('does not render its content until it is first opened', () => {
		let renders = 0;
		const Content = () => {
			renders++;
			return <span>Bonus Strength</span>;
		};
		render(
			<>
				<button data-tooltip-id="bonus">Strength</button>
				<Tooltip id="bonus" content={<Content />} />
			</>,
		);
		expect(renders).toBe(0);

		fireEvent.mouseEnter(screen.getByRole('button'));
		expect(renders).toBe(1);
	});

	it('opens on click, not on hover, when openOnClick is set', () => {
		render(
			<>
				<button data-tooltip-id="bonus">Strength</button>
				<Tooltip id="bonus" openOnClick clickable content={<span>Bonus Strength</span>} />
			</>,
		);
		fireEvent.mouseEnter(screen.getByRole('button'));
		expect(screen.queryByText('Bonus Strength')).toBeNull();

		fireEvent.click(screen.getByRole('button'));
		expect(screen.getByText('Bonus Strength')).toBeTruthy();
	});

	it('without hover, opens a hover tooltip on a tap and closes it on a tap elsewhere', async () => {
		pointer.hover = false;
		try {
			render(<Anchored />);
			fireEvent.click(screen.getByRole('button'));
			expect(await screen.findByText('Reforge to hit cap')).toBeTruthy();
			await opened();

			fireEvent.click(document.body);
			await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
		} finally {
			pointer.hover = true;
		}
	});

	// Only "core" for disableStyleInjection stops both stylesheets. An injected one lands after the bundle's <link> and
	// outranks the component's theme.
	it('injects no stylesheet of its own', async () => {
		render(<Anchored />);
		fireEvent.mouseEnter(screen.getByRole('button'));
		await screen.findByText('Reforge to hit cap');
		expect(document.querySelectorAll('style[id^="react-tooltip-"]')).toHaveLength(0);
	});
});

describe('Tooltip carriesLink', () => {
	afterEach(() => {
		pointer.hover = true;
	});

	// Two link anchors and a tooltip that names its anchor and links to its page, as the game tooltips do.
	const Linked = ({ carriesLink = true }: { carriesLink?: boolean }) => (
		<>
			<a href="https://example.com/1">first</a>
			<a href="https://example.com/2">second</a>
			<Tooltip
				id="linked"
				anchorSelect='a[href^="https://example.com/"]'
				carriesLink={carriesLink}
				render={({ activeAnchor }) => (
					<span>
						Tooltip of {activeAnchor?.textContent}
						<a href={activeAnchor?.getAttribute('href') ?? ''}>page</a>
					</span>
				)}
			/>
		</>
	);
	const pause = (ms: number) => act(() => new Promise(resolve => setTimeout(resolve, ms)));

	it('closes when the pointer leaves the anchor, onto the tooltip too', async () => {
		render(<Linked />);
		fireEvent.mouseOver(screen.getByText('first'));
		const tooltip = await screen.findByRole('tooltip');
		await opened();

		fireEvent.mouseOut(screen.getByText('first'), { relatedTarget: tooltip });
		fireEvent.mouseOver(tooltip);
		await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
	});

	it('opens on the focus Tab brings, not on one a dialog hands over', async () => {
		render(<Linked />);
		act(() => screen.getByText('first').focus());
		await pause(100);
		expect(screen.queryByRole('tooltip')).toBeNull();

		await userEvent.tab();
		expect(document.activeElement).toBe(screen.getByText('second'));
		expect(await screen.findByText(/Tooltip of second/)).toBeTruthy();
	});

	it('opens on no focus a click hands over after an earlier Tab', async () => {
		render(<Linked />);
		await userEvent.tab();
		fireEvent.pointerDown(document.body);
		act(() => screen.getByText('second').focus());
		await pause(100);
		expect(screen.queryByText(/Tooltip of second/)).toBeNull();
	});

	it('opens on the focus an arrow key moves, as in a menu', async () => {
		render(<Linked />);
		fireEvent.keyDown(document.body, { key: 'ArrowDown' });
		act(() => screen.getByText('first').focus());
		expect(await screen.findByText(/Tooltip of first/)).toBeTruthy();
	});

	it('switches to the next anchor the pointer moves onto', async () => {
		render(<Linked />);
		fireEvent.mouseOver(screen.getByText('first'));
		await screen.findByText(/Tooltip of first/);

		fireEvent.mouseOut(screen.getByText('first'), { relatedTarget: screen.getByText('second') });
		fireEvent.mouseOver(screen.getByText('second'), { relatedTarget: screen.getByText('first') });
		expect(await screen.findByText(/Tooltip of second/)).toBeTruthy();
	});

	it('without hover, opens on a tap of a link anchor instead of following it, and follows its own link', async () => {
		pointer.hover = false;
		render(<Linked />);
		// A tap focuses the link just before its click.
		act(() => screen.getByText('first').focus());
		expect(fireEvent.click(screen.getByText('first'))).toBe(false);
		const page = await screen.findByRole('link', { name: 'page' });
		expect(fireEvent.click(page)).toBe(true);
	});

	it('leaves a tapped link anchor to follow its link on a tooltip that carries none', () => {
		pointer.hover = false;
		render(<Linked carriesLink={false} />);
		expect(fireEvent.click(screen.getByText('first'))).toBe(true);
	});

	it('leaves a clicked link anchor to follow its link where there is hover', () => {
		render(<Linked />);
		expect(fireEvent.click(screen.getByText('first'))).toBe(true);
	});
});

describe('Tooltip render', () => {
	// A row a virtual list recycles: the same element, with another link put in place while the tooltip does not render again.
	const recycled = (href: string) => {
		render(
			<>
				<a href={href}>row</a>
				<Tooltip
					id="recycled"
					anchorSelect='a[href^="https://example.com/"]'
					render={({ activeAnchor }) => {
						const link = activeAnchor?.getAttribute('href');
						return link?.endsWith('/none') ? null : <span>Tooltip of {link}</span>;
					}}
				/>
			</>,
		);
		const anchor = screen.getByRole('link');
		return {
			anchor,
			relink: (to: string) => act(() => anchor.setAttribute('href', to)),
			hide: async () => {
				await opened();
				fireEvent.mouseOut(anchor);
				await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
			},
		};
	};

	it('shows what the anchor names now when it changed while closed', async () => {
		const { anchor, relink, hide } = recycled('https://example.com/1');
		fireEvent.mouseOver(anchor);
		expect(await screen.findByText('Tooltip of https://example.com/1')).toBeTruthy();
		await hide();

		relink('https://example.com/2');
		fireEvent.mouseOver(anchor);
		expect(await screen.findByText('Tooltip of https://example.com/2')).toBeTruthy();
	});

	it('follows the anchor while it is open', async () => {
		const { anchor, relink } = recycled('https://example.com/1');
		fireEvent.mouseOver(anchor);
		expect(await screen.findByText('Tooltip of https://example.com/1')).toBeTruthy();

		relink('https://example.com/2');
		expect(await screen.findByText('Tooltip of https://example.com/2')).toBeTruthy();
	});

	it('closes while open once the anchor names nothing', async () => {
		const { anchor, relink } = recycled('https://example.com/1');
		fireEvent.mouseOver(anchor);
		expect(await screen.findByText('Tooltip of https://example.com/1')).toBeTruthy();

		relink('https://example.com/none');
		await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
	});

	it('opens once an anchor that named nothing names something', async () => {
		const { anchor, relink } = recycled('https://example.com/none');
		fireEvent.mouseOver(anchor);
		fireEvent.mouseOut(anchor);

		relink('https://example.com/2');
		fireEvent.mouseOver(anchor);
		expect(await screen.findByText('Tooltip of https://example.com/2')).toBeTruthy();
	});
});
