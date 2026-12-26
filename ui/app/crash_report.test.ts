import { toastManager } from '@ui-kit/Toast';
import { expect, it, vi } from 'vitest';

import { noticeRepeatedCrashes } from './crash_report';

it('tells the user of repeated worker crashes once, on the third', () => {
	const add = vi.spyOn(toastManager, 'add').mockReturnValue('');
	const onCrash = noticeRepeatedCrashes();

	onCrash();
	onCrash();
	expect(add).not.toHaveBeenCalled();
	onCrash();
	expect(add).toHaveBeenCalledTimes(1);
	for (let i = 0; i < 5; i++) onCrash();
	expect(add).toHaveBeenCalledTimes(1);
});
