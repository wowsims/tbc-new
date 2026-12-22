// @vitest-environment node
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { SPEC_THEMES } from './spec_themes';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('SPEC_THEMES', () => {
	it('points every background image at a file under assets/img', () => {
		for (const theme of SPEC_THEMES) {
			expect(theme.backgroundImage, theme.key).toMatch(/^\/tbc\/assets\/img\//);
			const file = path.join(repoRoot, theme.backgroundImage!.replace(/^\/tbc\//, ''));
			expect(existsSync(file), file).toBe(true);
		}
	});
});
