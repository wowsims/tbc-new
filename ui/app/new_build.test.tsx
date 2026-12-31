import { withRelease } from '@testing/build_info';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { watchForNewBuild } from './new_build';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

const toasts = vi.hoisted(() => [] as Array<{ title?: string }>);
vi.mock('@ui-kit/Toast', async importOriginal => ({
	...(await importOriginal<typeof import('@ui-kit/Toast')>()),
	toastManager: {
		add: (options: { title?: string }) => {
			toasts.push(options);
			return '';
		},
		close: () => {},
	},
}));

const OWN = 'a'.repeat(40);
const NEWER = 'b'.repeat(40);
const OPENED_AT = 'https://www.wowsims.com/tbc/hunter/dps/#link';
const TEN_MINUTES = 10 * 60 * 1000;

let live = OWN;
const fetchVersion = vi.fn(async () => ({ ok: true, json: async () => ({ commit: live }) }));
const reload = vi.fn();
const replaceState = vi.fn();
// Each call adds listeners to the one document every test shares, and they come off after each test.
const removeListeners: Array<() => void> = [];
const tracked = (target: EventTarget) => {
	const add = target.addEventListener.bind(target);
	vi.spyOn(target, 'addEventListener').mockImplementation((type, listener, options) => {
		add(type, listener, options);
		removeListeners.push(() => target.removeEventListener(type, listener, options));
	});
};
const settle = async () => {
	for (let i = 0; i < 10; i++) await Promise.resolve();
};
let restoreRelease: () => void;

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubEnv('DEV', false);
	vi.stubGlobal('fetch', fetchVersion);
	vi.stubGlobal('location', { href: OPENED_AT, pathname: new URL(OPENED_AT).pathname, reload });
	vi.spyOn(history, 'replaceState').mockImplementation(replaceState);
	tracked(window);
	tracked(document);
	restoreRelease = withRelease({ date: '2026-11-01', commit: OWN, specs: {} });
	live = OWN;
});

afterEach(() => {
	removeListeners.splice(0).forEach(remove => remove());
	restoreRelease();
	sessionStorage.clear();
	document.body.innerHTML = '';
	toasts.length = 0;
	vi.clearAllMocks();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	vi.useRealTimers();
});

describe('watchForNewBuild', () => {
	it('reloads a page that opens on an older build at the URL it opened at, once per build and page', async () => {
		live = NEWER;
		watchForNewBuild();
		await settle();

		expect(fetchVersion).toHaveBeenCalledWith(expect.stringMatching(/^\/tbc\/version\.json\?\d+$/), { cache: 'no-store' });
		expect(replaceState).toHaveBeenCalledWith(history.state, '', OPENED_AT);
		expect(reload).toHaveBeenCalledTimes(1);

		// The server still answers with the old page after the reload.
		watchForNewBuild();
		await settle();
		expect(reload).toHaveBeenCalledTimes(1);

		// Back to another page of the tab, which the browser kept from the old build too.
		location.pathname = '/tbc/mage/';
		watchForNewBuild();
		await settle();
		expect(reload).toHaveBeenCalledTimes(2);
	});

	it.each(['click', 'keydown', 'input'])('offers the reload when a late answer finds the page in use by a %s', async type => {
		live = NEWER;
		document.body.innerHTML = '<div id="root"><button /></div>';
		watchForNewBuild();
		document.querySelector('button')!.dispatchEvent(new Event(type, { bubbles: true }));
		await settle();

		expect(reload).not.toHaveBeenCalled();
		expect(toasts).toEqual([expect.objectContaining({ title: 'sim.new_build.title' })]);

		await vi.advanceTimersByTimeAsync(TEN_MINUTES);
		await settle();
		expect(toasts).toHaveLength(1);
	});

	it('reloads when the only input came before the app was on screen, where the message could not show', async () => {
		live = NEWER;
		document.body.innerHTML = '<div id="root"></div>';
		watchForNewBuild();
		document.body.dispatchEvent(new Event('click', { bubbles: true }));
		await settle();

		expect(reload).toHaveBeenCalledTimes(1);
		expect(toasts).toEqual([]);
	});

	it('offers a reload once when a newer build is deployed while the page is open', async () => {
		watchForNewBuild();
		await settle();
		expect(reload).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(TEN_MINUTES);
		await settle();
		expect(toasts).toEqual([]);

		live = NEWER;
		await vi.advanceTimersByTimeAsync(TEN_MINUTES);
		await settle();
		expect(toasts).toEqual([expect.objectContaining({ title: 'sim.new_build.title' })]);

		await vi.advanceTimersByTimeAsync(TEN_MINUTES);
		document.dispatchEvent(new Event('visibilitychange'));
		await settle();
		expect(toasts).toHaveLength(1);
		expect(reload).not.toHaveBeenCalled();
	});

	it('asks again at once when Back brings the page back from memory or a chunk fails to load', async () => {
		watchForNewBuild();
		await settle();
		fetchVersion.mockClear();

		window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }));
		await settle();
		expect(fetchVersion).not.toHaveBeenCalled();

		live = NEWER;
		window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
		await settle();
		expect(toasts).toHaveLength(1);

		window.dispatchEvent(new Event('vite:preloadError'));
		await settle();
		expect(toasts).toHaveLength(1);
	});

	it('asks under a new address each time, as Chromium answers a restored page from its cache', async () => {
		watchForNewBuild();
		await settle();
		await vi.advanceTimersByTimeAsync(TEN_MINUTES);
		await settle();

		const asked = (fetchVersion.mock.calls as unknown as Array<[string]>).map(([url]) => url);
		expect(asked).toHaveLength(2);
		expect(new Set(asked).size).toBe(2);
	});

	it('leaves the dev server and a build that names no commit alone', async () => {
		vi.stubEnv('DEV', true);
		watchForNewBuild();
		vi.stubEnv('DEV', false);
		restoreRelease();
		restoreRelease = withRelease({ date: '', commit: '', specs: {} });
		watchForNewBuild();
		await settle();

		expect(fetchVersion).not.toHaveBeenCalled();
	});
});
