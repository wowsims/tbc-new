import { APLAction, APLRotation } from '@generated/proto/apl';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { makePlayer } from '@testing/apl/player';
import { source } from '@testing/apl/source';
import { act, fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ActionFieldList } from './ActionFieldList';

vi.mock('@sim/state/subscriptions', async () => {
	const { mockSubscriptions } = await import('@testing/sim/subscriptions');
	return mockSubscriptions((await import('@testing/apl/source')).source.subscribe);
});
vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

let actions = [APLAction.create({ action: { oneofKind: 'resetSequence', resetSequence: { sequenceName: 'seq' } } })];

const fieldConfig = () => ({
	id: 'actions',
	storeSubscribe: () => source.subscribe,
	getValue: () => actions,
	setValue: (_subject: unknown, next: Array<APLAction>) => {
		actions = next;
		source.notify();
	},
});

const mount = () => {
	const player = makePlayer(APLRotation.create(), () => source.notify());
	render(
		<SimHostProvider host={{ player, rootElem: document.body } as never}>
			<ActionFieldList player={player as never} config={fieldConfig() as never} />
		</SimHostProvider>,
	);
};

const items = () => Array.from(document.querySelectorAll<HTMLElement>('[data-testid="apl-action-list-item"]'));

const clickItemAction = (index: number, testId: string) => {
	const trigger = items()[index].querySelector<HTMLButtonElement>(':scope > [data-testid="tree-item-header"] > [data-testid="tree-item-actions"]')!;
	trigger.focus();
	act(() => void fireEvent.click(trigger));
	const action = document.querySelector(`[data-testid="tree-item-actions-popup"][data-open] [data-testid="${testId}"]`)!;
	act(() => void fireEvent.click(action));
};

describe('ActionFieldList', () => {
	it('copies a row, which a sequence needs as much as the priority list does', () => {
		mount();

		clickItemAction(0, 'apl-action-list-copy');

		expect(actions).toHaveLength(2);
		// A clone, not the same message: editing the copy must not edit the row it came from.
		expect(actions[1]).not.toBe(actions[0]);
		expect(actions[1]).toEqual(actions[0]);
		expect(items()).toHaveLength(2);
	});
});
