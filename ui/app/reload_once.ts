/**
 * Whether this tab may reload for `reason` under `key`, which uses that reload up. A reason names the build, so it is once
 * per build: a server can answer with two builds in turn during a deploy. Never without storage, where the reloads would
 * loop.
 */
export const mayReloadOnce = (key: string, reason: string): boolean => {
	try {
		const reloadedFor = sessionStorage.getItem(key)?.split(' ') ?? [];
		if (reloadedFor.includes(reason)) return false;
		sessionStorage.setItem(key, [...reloadedFor, reason].join(' '));
		return true;
	} catch {
		return false;
	}
};
