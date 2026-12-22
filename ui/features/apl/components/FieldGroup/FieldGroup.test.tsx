import { executePhaseThresholdFieldConfig, numberFieldConfig, stringFieldConfig } from '@features/apl/model/field_descriptors';
import { APLRotation, APLValueIsExecutePhase_ExecutePhaseThreshold as ExecutePhaseThreshold } from '@generated/proto/apl';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { makePlayer } from '@testing/apl/player';
import { source } from '@testing/apl/source';
import { act, fireEvent, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FieldGroup } from './FieldGroup';

vi.mock('@sim/state/subscriptions', async () => {
	const { mockSubscriptions } = await import('@testing/sim/subscriptions');
	return mockSubscriptions((await import('@testing/apl/source')).source.subscribe);
});
vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

let impl: Record<string, any>;
let player: ReturnType<typeof makePlayer>;

const setup = (initial: Record<string, any> = {}) => {
	source.listeners.clear();
	impl = initial;
	player = makePlayer(APLRotation.create(), () => source.notify());
};

const config = () => ({ getValue: () => impl, setValue: () => {} });

const mount = (fields: Array<any>) =>
	render(
		<SimHostProvider host={{ player, rootElem: document.body } as never}>
			<FieldGroup player={player as never} config={config() as never} fields={fields} />
		</SimHostProvider>,
	);

const root = () => document.querySelector('[data-testid="apl-picker-builder-root"]') as HTMLElement;
const stringInput = () => root().querySelector('[data-testid="adaptive-string-picker-root"] input') as HTMLInputElement;

beforeEach(() => {
	document.body.innerHTML = '';
});

describe('FieldGroup', () => {
	// `getValue` writes the spec's default, which is what makes a freshly picked kind show anything at all.
	it('fills an unset field with the spec default on the first read', () => {
		setup({});
		mount([numberFieldConfig('count', false)]);

		expect(impl.count).toBe(0);
	});

	// A saved 25%, 45% or 90% band loads as Unknown. Filling it with 20% would change the gate and drop
	// the sim's removed-band warning.
	it('leaves a loaded Unknown execute threshold unset and names it a removed band', () => {
		setup({ threshold: ExecutePhaseThreshold.Unknown });
		mount([executePhaseThresholdFieldConfig('threshold')]);

		expect(impl.threshold).toBe(ExecutePhaseThreshold.Unknown);
		expect(root().querySelector('button')?.textContent).toBe('rotation_tab.apl.execute_phases.removed');
	});

	it('writes the field and touches the rotation on a change', () => {
		setup({ text: 'a' });
		const touched = vi.spyOn(player, 'touchRotation');
		mount([stringFieldConfig('text')]);

		fireEvent.change(stringInput(), { target: { value: 'b' } });
		expect(impl.text).toBe('b');
		expect(touched).toHaveBeenCalled();
	});

	// `useStoreSubscribe` only re-reads `getValue` when its source notifies, so a field config
	// without a `storeSubscribe` renders once and then never again.
	it('re-reads a field when the rotation notifies', () => {
		setup({ text: 'a' });
		mount([stringFieldConfig('text')]);

		act(() => {
			impl.text = 'z';
			source.notify();
		});
		expect(stringInput().value).toBe('z');
	});
});
