import { lazy } from 'react';

import { MissingPageFile } from './MissingPageFile';

type Charts = Pick<typeof import('./charts'), 'Bar' | 'Chart' | 'Line'>;

// chart.js and its setup load with the first chart drawn, not with the page. Each one renders inside a Suspense. If a
// lazy component fails to load, React takes the whole page down, so a message takes the chart's place.
const charts = (): Promise<Charts> =>
	import('./charts').catch((error: unknown) => {
		console.error(error);
		return { Bar: MissingPageFile, Chart: MissingPageFile, Line: MissingPageFile } as Charts;
	});

export const Bar = lazy(() => charts().then(module => ({ default: module.Bar })));
export const Chart = lazy(() => charts().then(module => ({ default: module.Chart })));
export const Line = lazy(() => charts().then(module => ({ default: module.Line })));
