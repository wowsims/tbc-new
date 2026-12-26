/**
 * Whether this tab may reload for `build` under `key`, which uses that reload up. It is once per build, as a server can
 * answer with two builds in turn during a deploy, and never without storage, where the reloads would loop.
 */
export const mayReloadOnce = (key: string, build: string): boolean => {
	try {
		const reloadedFor = sessionStorage.getItem(key)?.split(' ') ?? [];
		if (reloadedFor.includes(build)) return false;
		sessionStorage.setItem(key, [...reloadedFor, build].join(' '));
		return true;
	} catch {
		return false;
	}
};
