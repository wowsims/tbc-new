import { withRelease } from '@testing/build_info';
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { loadPageFile } from './load_page_file';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

const reload = vi.fn();
const FAILURE = new TypeError('Failed to fetch dynamically imported module: https://www.wowsims.com/tbc/bundle/spec-AAAAAAAA.chunk.js');
const missing = () => Promise.reject(FAILURE);
let restoreRelease: () => void;

beforeEach(() => {
	vi.stubGlobal('location', { reload });
	vi.spyOn(console, 'error').mockImplementation(() => {});
	restoreRelease = withRelease({ date: '2026-11-01', commit: 'a'.repeat(40), specs: {} });
	document.body.innerHTML = '<div id="root"></div>';
});

afterEach(() => {
	restoreRelease();
	sessionStorage.clear();
	vi.clearAllMocks();
	vi.unstubAllGlobals();
});

it('answers with the file', async () => {
	expect(await loadPageFile(async () => 'spec')).toBe('spec');
	expect(reload).not.toHaveBeenCalled();
});

it('reloads the page once for a missing file, then shows a message', async () => {
	expect(await loadPageFile(missing)).toBeUndefined();
	expect(reload).toHaveBeenCalledTimes(1);

	await act(async () => {
		expect(await loadPageFile(missing)).toBeUndefined();
	});
	expect(reload).toHaveBeenCalledTimes(1);
	expect(screen.getByTestId('missing-page-file')).toBeDefined();
	expect(console.error).toHaveBeenCalledWith(FAILURE);
});

it('leaves a page the user is already leaving alone', async () => {
	const leaving = loadPageFile(async () => {
		window.dispatchEvent(new Event('beforeunload'));
		throw FAILURE;
	});
	expect(await leaving).toBeUndefined();
	expect(reload).not.toHaveBeenCalled();
	expect(screen.queryByTestId('missing-page-file')).toBeNull();
});

it('stops reloading when the server answers with two builds in turn', async () => {
	await act(async () => {
		for (const commit of ['a', 'b', 'a', 'b']) {
			restoreRelease();
			restoreRelease = withRelease({ date: '2026-11-01', commit: commit.repeat(40), specs: {} });
			document.body.innerHTML = '<div id="root"></div>';
			await loadPageFile(missing);
		}
	});
	expect(reload).toHaveBeenCalledTimes(2);
});

it('does not reload a tab that cannot remember it did', async () => {
	vi.spyOn(sessionStorage, 'getItem').mockImplementation(() => {
		throw new Error('storage is off');
	});
	await act(async () => {
		await loadPageFile(missing);
	});
	expect(reload).not.toHaveBeenCalled();
	expect(screen.getByTestId('missing-page-file')).toBeDefined();
});
