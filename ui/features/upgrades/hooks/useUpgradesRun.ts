import { useSimHost } from '@sim/context/SimHostContext';
import { useEffect, useState } from 'react';

import type { RunFn } from '../model/run';
import { createRunSession, type RunSession, type RunSessionEnv } from '../model/run_session';
import { describeRunError } from '../utils/format';
import { RUNNER_ENV } from '../utils/runner_env';
import { useUpgradesStoreApi } from './useUpgradesStore';

export type UpgradesRun = Pick<RunSession, 'start' | 'stop'>;

const SESSION_ENV: RunSessionEnv = { runner: RUNNER_ENV, describeError: describeRunError };

export function useUpgradesRun(runFn: RunFn): UpgradesRun {
	const host = useSimHost();
	const store = useUpgradesStoreApi();
	const [session] = useState(() => createRunSession(store, host, runFn, SESSION_ENV));
	useEffect(() => () => session.dispose(), [session]);
	return session;
}
