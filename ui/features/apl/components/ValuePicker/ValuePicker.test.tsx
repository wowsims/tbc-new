import { AplProvider } from '@features/apl/context/AplContext';
import { APLRotation, APLValue } from '@generated/proto/apl';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { makePlayer } from '@testing/apl/player';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ValuePicker } from './ValuePicker';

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

// The two tests about the cycle reset the module registry and import again, and their
// `await import(…)` re-evaluates the whole graph, which is why they carry their own timeout.
const constValue = (val: string) => APLValue.create({ value: { oneofKind: 'const', const: { val } }, uuid: { value: 'u-const' } });

/** `not(const)` — one value wrapping another, which is the smallest thing that needs the cycle. */
const notValue = () => APLValue.create({ value: { oneofKind: 'not', not: { val: constValue('5') } }, uuid: { value: 'u-not' } });

let rotation: APLRotation;
let player: ReturnType<typeof makePlayer>;

const setup = (value: APLValue | undefined) => {
	source.listeners.clear();
	rotation = APLRotation.create({ valueVariables: [{ name: 'root', value }] });
	player = makePlayer(rotation, () => source.notify());
};

const configForRoot = () => ({
	getValue: () => player.aplRotation.valueVariables[0].value,
	setValue: (_subject: unknown, next: APLValue | undefined) => {
		player.aplRotation.valueVariables[0].value = next;
		source.notify();
	},
});

const roots = () => Array.from(document.querySelectorAll('[data-testid="apl-value-picker-root"]'));
const kindTriggers = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-testid="apl-value-picker-root"] > button[aria-haspopup]'));

beforeEach(() => {
	document.body.innerHTML = '';
});

describe('ValuePicker', () => {
	// The cycle only holds because AplField dispatches inside its body: with a module-level
	// component table in AplField this throws instead of rendering.
	it('resolves the value -> field -> value cycle when ValuePicker is imported cold, first', async () => {
		vi.resetModules();
		setup(notValue());
		const cold = await import('./ValuePicker');
		render(<cold.ValuePicker player={player as never} config={configForRoot() as never} />);

		// Two levels: the `not`, and the `const` it holds.
		expect(roots()).toHaveLength(2);
		expect(roots()[1].closest('[data-testid="apl-picker-builder-root"]')).toBe(roots()[0].querySelector('[data-testid="apl-picker-builder-root"]'));
	}, 30000);

	it('resolves the same cycle when AplField is imported cold, first', async () => {
		vi.resetModules();
		setup(notValue());
		await import('../FieldGroup/AplField');
		const cold = await import('./ValuePicker');
		render(<cold.ValuePicker player={player as never} config={configForRoot() as never} />);

		expect(roots()).toHaveLength(2);
	}, 30000);

	it('shows the new kind’s operands when a value is replaced by another kind with the same fields', () => {
		const list = (kind: 'and' | 'or', vals: Array<string>) =>
			APLValue.create({ value: { oneofKind: kind, [kind]: { vals: vals.map(constValue) } } as APLValue['value'], uuid: { value: `u-${kind}` } });
		const operands = () =>
			Array.from(document.querySelectorAll<HTMLInputElement>('[data-testid="adaptive-string-picker-root"] input')).map(input => input.value);
		setup(list('and', ['1', '2']));
		render(
			<SimHostProvider host={{ player, rootElem: document.body } as never}>
				<ValuePicker player={player as never} config={configForRoot() as never} />
			</SimHostProvider>,
		);
		expect(operands()).toEqual(['1', '2']);

		act(() => {
			player.aplRotation.valueVariables[0].value = list('or', ['3']);
			source.notify();
		});
		expect(operands()).toEqual(['3']);
	});

	// The kind list leads with a "none" entry whose value is `undefined`, so an empty value
	// matches an option.
	it('shows the "none" option, not the default label, for a value with no kind', () => {
		setup(undefined);
		render(<ValuePicker player={player as never} config={configForRoot() as never} />);

		expect(kindTriggers()[0].textContent).toBe('rotation_tab.apl.values.none');
	});

	it.each([
		['an Eclipse condition', { oneofKind: 'druidCurrentEclipsePhase', druidCurrentEclipsePhase: { eclipsePhase: 2 } }, 'current_eclipse_phase'],
		['a condition the pre-pull list does not offer', { oneofKind: 'currentTime', currentTime: {} }, 'current_time'],
	])('names %s a saved row still holds, offers it in no menu and leaves it as it is', async (_case, value, key) => {
		setup(APLValue.create({ value: value as never, uuid: { value: 'u' } }));
		render(
			<AplProvider isPrepull>
				<ValuePicker player={player as never} config={configForRoot() as never} />
			</AplProvider>,
		);
		expect(kindTriggers()[0].textContent).toBe(`rotation_tab.apl.values.${key}.label`);

		await act(async () => {
			fireEvent.click(kindTriggers()[0]);
		});
		expect(screen.getAllByRole('menuitemradio').map(item => item.textContent)).not.toContain(`rotation_tab.apl.values.${key}.label`);
		expect(player.aplRotation.valueVariables[0].value!.value).toEqual(value);
	});
});
