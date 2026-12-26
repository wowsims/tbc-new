import type { CombatLog } from '@sim/proto/combat_log';
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LogRow } from './LogRow';

vi.mock('./LogLine', () => ({ LogLine: ({ log }: { log: CombatLog }) => <span>{log.raw}</span> }));

const log = { kind: 'plain', raw: 'a line', timestamp: 65.25 } as CombatLog;

const sizedRow = (scrollWidth: number, clientWidth: number) => {
	const proto = Object.getPrototypeOf(document.createElement('div'));
	vi.spyOn(proto, 'scrollWidth', 'get').mockReturnValue(scrollWidth);
	vi.spyOn(proto, 'clientWidth', 'get').mockReturnValue(clientWidth);
};

afterEach(() => vi.restoreAllMocks());

describe('LogRow', () => {
	// This is the width-repair mechanism, so it has to fire.
	it('reports its own width once, when the line does not fit', () => {
		const onWidth = vi.fn();
		sizedRow(900, 400);
		render(<LogRow log={log} onWidth={onWidth} />);

		expect(onWidth).toHaveBeenCalledTimes(1);
		expect(onWidth).toHaveBeenCalledWith(900);
	});

	it('says nothing while the line already fits', () => {
		const onWidth = vi.fn();
		sizedRow(400, 400);
		render(<LogRow log={log} onWidth={onWidth} />);

		expect(onWidth).not.toHaveBeenCalled();
	});
});
