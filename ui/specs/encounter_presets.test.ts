import { readFileSync } from 'node:fs';

import { UIDatabase } from '@generated/proto/ui';
import { expect, it } from 'vitest';

interface Build {
	encounter: { targets: Array<{ id: number; name: string; canCrush?: boolean }> };
}

const BUILDS = import.meta.glob<Build>('./*/*/builds/*_encounter_only.build.json', { eager: true, import: 'default' });

// The bosses as the sim defines them, by NPC id.
const bosses = new Map(
	UIDatabase.fromJson(JSON.parse(readFileSync('assets/database/db.json', 'utf8')), { ignoreUnknownFields: true })
		.encounters.flatMap(encounter => encounter.targets)
		.map(({ target }) => [target!.id, target!]),
);

it('lets the boss of an encounter preset land crushing blows where the sim does', () => {
	const targets = Object.entries(BUILDS).flatMap(([file, { encounter }]) => encounter.targets.map(target => ({ file, ...target })));
	const wrong = targets.filter(({ id, canCrush = false }) => canCrush !== bosses.get(id)?.canCrush).map(({ file, name }) => `${name} in ${file}`);

	expect(targets).not.toEqual([]);
	expect(wrong).toEqual([]);
});
