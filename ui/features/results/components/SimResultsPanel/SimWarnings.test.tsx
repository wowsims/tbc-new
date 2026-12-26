import { WarningsRegistry } from '@features/results/model/warnings';
import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

const { SimWarnings } = await import('./SimWarnings');

const registryWith = (...contents: string[]) => {
	const registry = new WarningsRegistry();
	contents.forEach(content => registry.add({ updateOn: () => () => {}, getContent: () => content }));
	return registry;
};

const zone = () => document.querySelector('[data-testid="warning-zone"] [data-testid="warning-trigger"]') as HTMLElement | null;
const shown = () => !!zone();

describe('SimWarnings', () => {
	it('picks up a warning the registry gains while ready, and drops it again', () => {
		const registry = registryWith();
		const remove = { current: () => {} };
		render(<SimWarnings warnings={registry} ready />);
		expect(shown()).toBe(false);

		act(() => {
			remove.current = registry.add({ updateOn: () => () => {}, getContent: () => 'profession requirement not met' });
		});
		expect(shown()).toBe(true);

		act(() => remove.current());
		expect(shown()).toBe(false);
	});

	it('subscribes only once ready, so a warning raised while loading does not show', () => {
		const registry = registryWith();
		const { rerender } = render(<SimWarnings warnings={registry} ready={false} />);

		act(() => void registry.add({ updateOn: () => () => {}, getContent: () => 'unspent talent points' }));
		expect(shown()).toBe(false);

		rerender(<SimWarnings warnings={registry} ready />);
		expect(shown()).toBe(true);
	});

	it('takes its tooltip with it on unmount', () => {
		const { unmount } = render(<SimWarnings warnings={registryWith('an enchant needs a profession')} ready />);
		unmount();

		expect(document.querySelector('.sim-tooltip')).toBeNull();
	});
});
