import { BUILD_INFO } from '@sim/constants/build_info';
import { createRoot } from 'react-dom/client';

import { MissingPageFile } from '../shared/MissingPageFile';
import { mayReloadOnce } from './reload_once';

// The builds this tab reloaded for because of a missing file, kept across the reload.
const RELOADED_FOR_KEY = 'tbc_reloaded_for_missing_file';

/**
 * Loads a file the page cannot start without. The host may not have it on a page of an older build, and for a short while
 * after a deploy.
 */
export const loadPageFile = async <T,>(load: () => Promise<T>): Promise<T | undefined> => {
	// Firefox fails a running import when the user leaves the page, and a reload would keep them on it.
	let leaving = false;
	const leave = () => (leaving = true);
	window.addEventListener('beforeunload', leave);
	try {
		return await load();
	} catch (error) {
		if (leaving) return undefined;
		if (mayReloadOnce(RELOADED_FOR_KEY, BUILD_INFO.commit)) {
			location.reload();
			return undefined;
		}
		console.error(error);
		createRoot(document.getElementById('root')!).render(<MissingPageFile />);
		return undefined;
	} finally {
		window.removeEventListener('beforeunload', leave);
	}
};
