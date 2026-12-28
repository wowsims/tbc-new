import { SimHostProvider } from '@sim/context/SimHostContext';
import type { CustomSection as CustomSectionConfig } from '@sim/spec_config';
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The real source selects from a zustand store on `player.sim`; this file is about *whether* the
// section subscribes and what it does with the answer, so the source is stubbed and driven directly.
const source = vi.hoisted(() => {
	const listeners = new Set<() => void>();
	return { listeners, subscribed: 0, notify: () => listeners.forEach(listener => listener()) };
});
vi.mock('@sim/state/subscriptions', async () => {
	const { noopSubscribe } = await import('@testing/sim/fake_host');
	const { mockSubscriptions } = await import('@testing/sim/subscriptions');
	return mockSubscriptions(noopSubscribe, {
		subscribePlayerChange: () => {
			source.subscribed++;
			return (onChange: () => void) => {
				source.listeners.add(onChange);
				return () => source.listeners.delete(onChange);
			};
		},
	});
});

// It takes a live player and is covered by its own suite.
vi.mock('@features/inputs/components/ConnectedInput', () => ({
	ConnectedInput: ({ config }: { config: { id: string; layout?: string } }) => (
		<div data-testid="input-picker-stub" data-id={config.id} data-layout={config.layout} />
	),
}));

const { CustomSection } = await import('./CustomSection');

/** Stands in for the player: the one flag the `when` predicates below ask about. */
const player = { shown: true };

const mount = (section: Partial<CustomSectionConfig<any>>) => {
	const { container } = render(
		<SimHostProvider host={{ player } as never}>
			<CustomSection section={{ id: 'totems', title: 'Totems', ...section } as CustomSectionConfig<any>} />
		</SimHostProvider>,
	);
	return container.querySelector('[data-testid="content-block"]') as HTMLElement;
};

describe('CustomSection', () => {
	beforeEach(() => {
		player.shown = true;
		source.listeners.clear();
		source.subscribed = 0;
	});

	it('renders its inputs into the block body, two to a line', () => {
		const body = mount({ inputs: [{ id: 'disable-immolate', type: 'boolean' }] as never }).querySelector('[data-testid="content-block-body"]')!;
		expect(body.querySelector('.grid-cols-2 > [data-testid="input-picker-stub"]')!.getAttribute('data-id')).toBe('disable-immolate');
	});

	it('does not subscribe at all when the section declares no `when`', () => {
		mount({});
		expect(source.subscribed).toBe(0);
		expect(source.listeners.size).toBe(0);
	});

	it('unmounts and remounts the block as the player changes', () => {
		const block = () => document.querySelector('[data-testid="content-block"]');
		mount({ when: ((subject: typeof player) => subject.shown) as unknown as CustomSectionConfig<any>['when'] });
		expect(block()).toBeTruthy();

		act(() => {
			player.shown = false;
			source.notify();
		});
		expect(block()).toBeNull();

		act(() => {
			player.shown = true;
			source.notify();
		});
		expect(block()).toBeTruthy();
	});
});
