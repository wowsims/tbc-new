import { composeStories, type Meta, setProjectAnnotations, type StoryObj } from '@storybook/react-vite';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import * as preview from '../../../.storybook/preview';

const annotations = setProjectAnnotations([preview]);
beforeAll(annotations.beforeAll);

// No server answers the database, the enchant descriptions, Wowhead's item tooltips or GitHub's release of the addon here, and a
// failed load rejects after the story's test has ended. Hoisted, since the addon importer asks GitHub as
// soon as the stories load.
vi.hoisted(() => {
	const realFetch = globalThis.fetch;
	vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
		/\/assets\/database\/|\/assets\/enchants\/descriptions\.json$|^https:\/\/(nether\.wowhead|api\.github)\.com\//.test(String(input))
			? Promise.resolve(Response.json({}))
			: realFetch(input, init),
	);
});

type StoriesModule = { default: Meta } & Record<string, StoryObj>;

const modules = import.meta.glob<StoriesModule>('../../**/*.stories.tsx', { eager: true });

describe.each(Object.entries(modules))('%s', (_file, mod) => {
	const stories = Object.entries(composeStories(mod));
	it.each(stories)('%s mounts', async (_name, story) => {
		if (story.parameters?.smoke === false) {
			expect(story.parameters.smokeReason).toMatch(/\S/);
			return;
		}
		const canvasElement = document.body.appendChild(document.createElement('div'));
		try {
			await story.run({ canvasElement });
			expect(canvasElement.childElementCount).toBeGreaterThan(0);
		} finally {
			canvasElement.remove();
		}
	});
});
