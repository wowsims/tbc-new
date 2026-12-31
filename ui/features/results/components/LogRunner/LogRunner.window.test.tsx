import { SimHostProvider } from '@sim/context/SimHostContext';
import type { CombatLog } from '@sim/proto/combat_log';
import { render, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SimResultData } from '../../model/result_data';
import { LogRunner } from './LogRunner';

const LINES = 6000;
const VIEWPORT = 800;

// About what a 5 minute fight logs.
const FIGHT = {
	result: {
		logs: Array.from({ length: LINES }, (_, index) => ({
			kind: 'plain',
			raw: `line ${index}`,
			logIndex: index,
			timestamp: (index * 300) / LINES,
			source: null,
			target: null,
			actionId: null,
			spellSchool: null,
			activeAuras: [],
		})) as unknown as Array<CombatLog>,
		getTargets: () => [{ index: 0 }],
	},
	filter: {},
} as unknown as SimResultData;

vi.mock('../../hooks/useSimResult', () => ({ useSimResult: () => FIGHT }));
vi.mock('./LogLine', () => ({ LogLine: ({ log }: { log: CombatLog }) => <span>{log.raw}</span> }));

afterEach(() => vi.unstubAllGlobals());

describe('LogRunner row window', () => {
	it('keeps the height of every line of a 5 minute fight and mounts only the ones near the viewport', () => {
		vi.stubGlobal('innerHeight', VIEWPORT);
		const { container } = render(<LogRunner active />, {
			wrapper: ({ children }) => <SimHostProvider host={{ rootElem: document.body } as never}>{children}</SimHostProvider>,
		});

		const list = within(container).getByTestId('log-runner-logs');
		const rows = within(list).getAllByTestId('virtual-list-row');
		expect(parseFloat(list.style.height)).toBe(LINES * 32);
		expect(rows.length).toBeGreaterThanOrEqual(VIEWPORT / 32);
		expect(rows.length).toBeLessThan(100);
	});
});
