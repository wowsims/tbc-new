import { describe, expect, it } from 'vitest';

import { tooltipAnchorProps } from './utils';

describe('tooltipAnchorProps', () => {
	// An anchor pointing at a tooltip with nothing to say still opens an empty one.
	it('emits nothing for a value with no tooltip', () => {
		expect(tooltipAnchorProps(undefined)).toEqual({});
		expect(tooltipAnchorProps(undefined, undefined)).toEqual({});
	});

	it('keeps an empty string as content, which is not the same as absent', () => {
		expect(tooltipAnchorProps('t1', '')).toEqual({ 'data-tooltip-id': 't1', 'data-tooltip-content': '' });
	});
});
