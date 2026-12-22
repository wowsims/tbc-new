import { AplProvider } from '@features/apl/context/AplContext';
import { APLAction, APLActionCatOptimalRotationAction, APLRotation } from '@generated/proto/apl';
import { makePlayer } from '@testing/apl/player';
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const source = vi.hoisted(() => {
	const listeners = new Set<() => void>();
	return {
		listeners,
		subscribe: (onChange: () => void) => {
			listeners.add(onChange);
			return () => listeners.delete(onChange);
		},
		notify: () => Array.from(listeners).forEach(listener => listener()),
	};
});

vi.mock('@sim/state/subscriptions', async () => (await import('@testing/sim/subscriptions')).mockSubscriptions(source.subscribe));
vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

let rotation: APLRotation;
let player: ReturnType<typeof makePlayer>;

const setup = (action: APLAction) => {
	source.listeners.clear();
	rotation = APLRotation.create({ priorityList: [{ action }] });
	player = makePlayer(rotation, () => source.notify());
};

const configForRoot = () => ({
	getValue: () => player.aplRotation.priorityList[0].action,
	setValue: (_subject: unknown, next: APLAction) => {
		player.aplRotation.priorityList[0].action = next;
		source.notify();
	},
});

import { ActionPicker } from './ActionPicker';

// Statically imported for every test that is not about the module cycle: a dynamic import inside
// a test body re-transforms the whole value/action graph and counts against that test's timeout.
const roots = () => Array.from(document.querySelectorAll('[data-testid="apl-action-picker-root"]'));

beforeEach(() => {
	document.body.innerHTML = '';
});

describe('ActionPicker', () => {
	it('re-reads the action when the rotation notifies', () => {
		setup(APLAction.create());
		render(<ActionPicker player={player as never} config={configForRoot() as never} />);

		expect(document.querySelector('[data-testid="apl-picker-builder-root"]')).toBeNull();

		act(() => {
			player.aplRotation.priorityList[0].action!.action = { oneofKind: 'resetSequence', resetSequence: { sequenceName: 'seq' } };
			source.notify();
		});

		expect(document.querySelector('[data-testid="apl-picker-builder-root"]')).not.toBeNull();
	});

	// The action half of the value/action cycle. Importing ActionPicker cold, first, after a module
	// registry reset is what makes the cycle observable.
	it('resolves the action tree’s own module cycle when ActionPicker is imported cold, first', async () => {
		vi.resetModules();
		setup(
			APLAction.create({
				action: { oneofKind: 'sequence', sequence: { name: '', actions: [{ action: { oneofKind: 'castSpell', castSpell: {} } }] } },
			}),
		);
		const cold = await import('./ActionPicker');
		render(<cold.ActionPicker player={player as never} config={configForRoot() as never} />);
		await act(async () => {});

		expect(roots()).toHaveLength(2);
	}, 30000);

	it('names the action a simple cat rotation is converted to, which no menu offers', () => {
		setup(APLAction.create({ action: { oneofKind: 'catOptimalRotationAction', catOptimalRotationAction: APLActionCatOptimalRotationAction.create() } }));
		render(<ActionPicker player={player as never} config={configForRoot() as never} />);

		expect(document.body.textContent).toContain('rotation_tab.apl.actions.cat_optimal_rotation.label');
	});

	it('renders no condition in the pre-pull list, whose actions the sim runs without one', () => {
		setup(APLAction.create({ action: { oneofKind: 'resetSequence', resetSequence: { sequenceName: 'seq' } } }));
		render(
			<AplProvider isPrepull>
				<ActionPicker player={player as never} config={configForRoot() as never} />
			</AplProvider>,
		);

		expect(roots()).toHaveLength(1);
		expect(document.querySelector('[data-testid="apl-action-condition"]')).toBeNull();
	});

	it('keeps a schedule’s own condition and renders none for the action it schedules', async () => {
		setup(
			APLAction.create({
				action: { oneofKind: 'schedule', schedule: { schedule: '0s', innerAction: { action: { oneofKind: 'castSpell', castSpell: {} } } } },
			}),
		);
		render(<ActionPicker player={player as never} config={configForRoot() as never} />);
		await act(async () => {});

		const [outer, inner] = roots();
		expect(inner).toBeDefined();
		expect(outer.children[0].getAttribute('data-testid')).toBe('apl-action-condition');
		expect(inner.querySelector('[data-testid="apl-action-condition"]')).toBeNull();
		expect(document.querySelectorAll('[data-testid="apl-action-condition"]')).toHaveLength(1);
	});

	it('renders a saved schedule that holds no inner action', async () => {
		setup(APLAction.fromJson({ schedule: {} }));
		render(<ActionPicker player={player as never} config={configForRoot() as never} />);
		await act(async () => {});

		expect(roots()).toHaveLength(2);
	});

	it('renders no condition for the actions of a sequence', async () => {
		setup(
			APLAction.create({
				action: { oneofKind: 'sequence', sequence: { name: 'opener', actions: [{ action: { oneofKind: 'castSpell', castSpell: {} } }] } },
			}),
		);
		render(<ActionPicker player={player as never} config={configForRoot() as never} />);
		await act(async () => {});

		expect(roots()).toHaveLength(2);
		expect(document.querySelectorAll('[data-testid="apl-action-condition"]')).toHaveLength(1);
		expect(roots()[0].children[0].getAttribute('data-testid')).toBe('apl-action-condition');
	});
});
