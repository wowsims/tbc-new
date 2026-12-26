import { ConnectedInput } from '@features/inputs/components/ConnectedInput';
import * as OtherInputs from '@features/settings/model/other_inputs';
import { IndividualSimSettings } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { InputConfig, SpecDefinition } from '@sim/spec_config';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const modules = import.meta.glob<{ default: SpecDefinition<any> }>('./*/*/spec.ts');

beforeAll(() => serveDatabase());

describe.each(Object.entries(modules))('%s', (_path, load) => {
	it('still saves after a fraction is typed into each of its number inputs', async () => {
		const config = (await load()).default;
		const { host } = await makeIndividualSim({ spec: config.spec, config });
		const inputs = [
			// The page adds some of these to a spec by its stats, so every spec gets them all here.
			...Object.values(OtherInputs).filter(input => typeof input === 'object'),
			...(config.playerInputs?.inputs ?? []),
			...(config.rotationInputs?.inputs ?? []),
			...config.otherInputs.inputs.filter(input => !(Object.values(OtherInputs) as Array<unknown>).includes(input)),
			...(config.sections ?? []).flatMap(section => section.inputs ?? []),
		] as Array<InputConfig<any>>;

		const failed: Array<string> = [];
		for (const input of inputs.filter(({ type }) => type === 'number')) {
			render(
				<SimHostProvider host={host}>
					<ConnectedInput config={{ ...input, showWhen: undefined, enableWhen: undefined } as typeof input} />
				</SimHostProvider>,
			);
			act(() => void fireEvent.change(screen.getByRole('textbox'), { target: { value: '12.5' } }));
			try {
				IndividualSimSettings.toBinary(host.toProto());
			} catch (error) {
				failed.push(`${input.id}: ${error}`);
			}
			cleanup();
		}
		expect(failed).toEqual([]);
	});
});
