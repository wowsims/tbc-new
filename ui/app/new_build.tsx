import { checkWhileOpen } from '@app/version_checks';
import i18n from '@i18n/config';
import { BUILD_INFO } from '@sim/constants/build_info';
import { REPO_NAME } from '@sim/constants/other';
import { isDevMode } from '@sim/utils/env';
import { Button } from '@ui-kit/Button';
import { toastManager } from '@ui-kit/Toast';

import { mayReloadOnce } from './reload_once';

// Back, Forward and a tab the browser restores at start show the page from the browser's cache without asking the
// server: the host's `max-age=0, must-revalidate` does not hold on those loads. The files the sim fetches by a fixed
// name after the load (lib.wasm.gz and the workers) still come from the server, so such a page runs its old code
// against the new sim until it is reloaded.
const VERSION_URL = `/${REPO_NAME}/version.json`;
// The builds this tab reloaded for, each with the page it was on, kept across the reload.
const RELOADED_FOR_KEY = 'tbc_reloaded_for_build';

const liveCommit = async (): Promise<string | undefined> => {
	try {
		// Chromium keeps even a `no-store` answer and gives it to a restored page, so each question has an address of its own.
		const response = await fetch(`${VERSION_URL}?${Date.now()}`, { cache: 'no-store' });
		// The host answers a missing file with a page, which does not parse.
		const { commit } = await response.json();
		return response.ok && typeof commit === 'string' && commit ? commit : undefined;
	} catch {
		return undefined;
	}
};

const offerReload = () => {
	toastManager.add({
		variant: 'info',
		title: i18n.t('sim.new_build.title'),
		autohide: false,
		body: (
			<>
				<p>{i18n.t('sim.new_build.message')}</p>
				<Button variant="outline-light" onClick={() => location.reload()}>
					{i18n.t('sim.new_build.reload_button')}
				</Button>
			</>
		),
	});
};

/**
 * Reloads a page that opens on an older build than the deploy, or offers the reload when the page is already in use. It
 * offers one as well once a newer build is deployed while the page is open.
 */
export const watchForNewBuild = () => {
	if (isDevMode() || !BUILD_INFO.commit) return;

	// A link's settings are read from the hash and then cleared, so the reload goes back to the URL the page opened at.
	const openedAt = location.href;
	let offered = false;
	const offerOnce = () => {
		if (offered) return;
		offered = true;
		offerReload();
	};
	const newerBuild = async () => {
		const commit = await liveCommit();
		return commit && commit !== BUILD_INFO.commit ? commit : undefined;
	};

	// Nothing has been done yet on a page that has just opened, so it reloads. It does so once per build and page: a
	// server that still answers with the old page cannot loop it, and Back to another old page of the tab reloads that
	// page too. A slow answer can find the page clicked or typed on, with a change or a run to lose, so it asks there.
	// Input before the app is on screen has nothing to lose, and the message would have no place to show.
	// navigator.userActivation cannot tell: it starts true on a page a click on the site led to.
	let inUse = false;
	const onInput = () => {
		inUse ||= !!document.getElementById('root')?.hasChildNodes();
	};
	for (const type of ['click', 'keydown', 'input']) window.addEventListener(type, onInput, { capture: true });
	void newerBuild().then(commit => {
		if (!commit) return;
		if (inUse) return offerOnce();
		if (!mayReloadOnce(RELOADED_FOR_KEY, commit + location.pathname)) return;
		history.replaceState(history.state, '', openedAt);
		location.reload();
	});

	// A page that has been open for a while may hold results, so it asks first.
	const versionChecks = checkWhileOpen(() => {
		if (offered) return;
		void newerBuild().then(commit => {
			if (commit) offerOnce();
		});
	});
	// The host deletes the old build's chunks on a deploy, so a chunk the page imports late fails to load.
	window.addEventListener('vite:preloadError', versionChecks.checkNow);
};
