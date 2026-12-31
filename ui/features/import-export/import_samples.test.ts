// What a player can paste or open today, and what each leaves on the page. The samples stand for texts players have
// saved, so an edit to an importer may add to this file and never change what a sample does.
import { APLRotation } from '@generated/proto/apl';
import { Profession, Race, Spec } from '@generated/proto/common';
import { IndividualSimSettings } from '@generated/proto/ui';
import type { JsonObject, JsonValue } from '@protobuf-ts/runtime';
import type { SpecDefinition } from '@sim/spec_config';
import { LinkImportPrompt } from '@sim/state/link_import_prompt';
import { encodeLinkHash } from '@sim/state/sim_links';
import { makeIndividualSim } from '@testing/sim/individual_sim';
import { memoryEnv } from '@testing/sim/memory_env';
import { loadRealDatabase } from '@testing/sim/real_database';
import { acceptAll, loadSettings, STORAGE_KEY } from '@testing/sim/stat_filters';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { SimHostObject } from '../../app/individual_sim_ui';
import dpsWarrior from '../../specs/warrior/dps/spec';
import { ADDON_IMPORTER } from './importers/addon';
import { JSON_IMPORTER } from './importers/json';
import { SIXTY_UPGRADES_IMPORTER } from './importers/sixty_upgrades';
import type { ImporterDefinition } from './importers/types';
import { WOWHEAD_GEAR_PLANNER_IMPORTER } from './importers/wowhead_gear_planner';

// The addon importer asks GitHub for the addon's version as it loads.
vi.hoisted(() => {
	(globalThis as unknown as { fetch: unknown }).fetch = () => Promise.reject(new Error('offline'));
});
vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());
const toast = vi.hoisted(() => vi.fn());
vi.mock('@ui-kit/Toast', () => ({ toastManager: { add: toast } }));

beforeAll(() => loadRealDatabase());

// A page through the host's own `fromProto`, with its migrations.
const page = async (location?: Parameters<typeof memoryEnv>[0], saved?: string) => {
	const env = memoryEnv(location);
	if (saved) env.storage.setItem(STORAGE_KEY, saved);
	const def = dpsWarrior as SpecDefinition<Spec.SpecDpsWarrior>;
	const { sim, player } = await makeIndividualSim({ spec: def.spec, config: def, env });
	const host = Object.assign(Object.create(SimHostObject.prototype), {
		simDisabled: false,
		player,
		sim,
		individualConfig: def,
		reforger: null,
		applyDefaults: () => sim.applyDefaults(false, false),
	}) as SimHostObject<any>;
	return { host, sim, player };
};

// A slot or stat list reads by index, without its empty places.
const sparse = (value: JsonValue): JsonValue => {
	if (value === null || typeof value !== 'object') return value;
	if (!Array.isArray(value)) return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, sparse(entry)]));
	return value.length > 6
		? Object.fromEntries(value.map((entry, i) => [i, sparse(entry)]).filter(([, entry]) => entry !== 0 && JSON.stringify(entry) !== '{}'))
		: value.map(sparse);
};

const jsonOf = (settings: IndividualSimSettings) => sparse(IndividualSimSettings.toJson(settings)) as JsonObject;

// What the viewer has of their own, for the parts an import must leave alone.
const viewerPage = async () => {
	const built = await page();
	const { player, sim } = built;
	sim.applyDefaults(false, false);
	player.setName('Player');
	player.setRace(Race.RaceHuman);
	player.setProfessions([Profession.Mining]);
	player.setTalentsString('3');
	player.setAplRotation(APLRotation.fromJson({ type: 'TypeAPL', priorityList: [{ action: { castSpell: { spellId: { spellId: 30324 } } } }] }));
	return built;
};

// The fields that differ, the player's own under `player`.
const changes = (before: JsonObject, after: JsonObject) => {
	const differing = (a: JsonObject, b: JsonObject) =>
		Object.fromEntries(
			[...new Set([...Object.keys(a), ...Object.keys(b)])]
				.filter(key => JSON.stringify(a[key]) !== JSON.stringify(b[key]))
				.map(key => [key, (b[key] ?? null) as JsonValue]),
		);
	const { player, ...rest } = differing(before, after);
	return { ...rest, ...(player ? { player: differing(before.player as JsonObject, after.player as JsonObject) } : {}) };
};

const imported = async (importer: ImporterDefinition, text: string) => {
	const { host } = await viewerPage();
	const before = jsonOf(host.toProto());
	await importer.onImport(host, text);
	return changes(before, jsonOf(host.toProto()));
};

// The load of a page whose link is `location`, over what the viewer had saved, with everything it offers imported.
const linked = async (location: { hash: string; search: string }) => {
	const saved = (await viewerPage()).host.toProto();
	const built = await page(location, IndividualSimSettings.toJsonString(saved));
	const linkImport = new LinkImportPrompt();
	loadSettings(built, linkImport);
	acceptAll(linkImport);
	return changes(jsonOf(saved), jsonOf(built.host.toProto()));
};

// Links written by the exporter as it is today: a Warrior's two pieces, talents, rotation, flask, options and fight.
const DEFAULT_LINK =
	'eJyrEOBismB0YqpgFGKKYJGayLWBWYCDXYBRyoKLn+PuI0aJ3eJKbDP/Ml6/zcjFgBOyc/TeY5T4KALiKLEIHNvEqLWBRUKA6wITwyigKhC6wTjQTqAVsLrKgieJQaHQaLqiCRjG6cqJiYNxFRMvFzcXpyRExMVhFxOrsbGugekJJqZbTAyPmHglmIU4pdilWLmYOdoSGpkh6kQcupgZlEQ9BDjB3ANxDkYcBas+Myp4SrADAMQIJAE=';
const SETTINGS_LINK =
	'eJyrENCS59ghLsAswe7FlJpnwBjEYsBowVjB2Mg4ayYI7LSXusS5gVlAgFHKgouf4+4jRond4kpsM/8yXr/NyMWAE7Jz9N5jlPgoAuJobWCREOC6wMQwCqgKhG4wDrQTaAWsrrLgSVxQKDSarmgChnG62sXEamysa2AahJJ0PthD6Bf2A+Wus2dA4A4O+3/YQ+Tf2Le+Dtwh1/raHlI4n7T/phHTf+jrlwFzNzoQusGYBgZsDhCBH4PGaZSCKAMI/YFoHwEAH2pDyQ==';
const NOTHING_TICKED_LINK =
	'eJyrENCS59ghLsAswe7FlJpnwBjEYsBowVjB2Mg4ayYI7LTnYrJgdGKqYBRiimCRmsi1gVmAg12AUcqCi5/j7iNGid3iSmwz/zJev83IxYATsnP03mOU+CgC4iixCBzbxKi1gUVCgOsCE8MooCoQusE40E6gFbC6yoIniUGh0Gi6ogkYxunKiYmDcRUTLxc3F6ckRMTFYRcTq7GxroHpCSamW0wMj5h4JZiFOKXYpVi5mDnaEhqZIepEHLqYGZREPQQ4wdwDcQ5GHAWrPjMqeEqwB6EkxA/2EPqF/YB4kYGB4ewZELiDw/4f9hD5N/atrwN3yLW+tocU/yftv2nE9B/6+mXA3I0OhG4wpoEBmwNE4MegcRqlIMoAQn8g2kcAWh9SuQ==';

describe('a sim link', () => {
	it('without a category list loads every category but the UI settings', async () => {
		expect(await linked({ hash: `#${DEFAULT_LINK}`, search: '' })).toMatchInlineSnapshot(`
			{
			  "debuffs": {
			    "sunderArmor": true,
			  },
			  "encounter": {
			    "apiVersion": 17,
			    "duration": 123,
			    "targets": [
			      {
			        "id": 31146,
			        "level": 73,
			        "mobType": "MobTypeMechanical",
			      },
			    ],
			  },
			  "partyBuffs": {
			    "drums": "LesserDrumsOfBattle",
			  },
			  "player": {
			    "buffs": {
			      "blessingOfKings": true,
			    },
			    "consumables": {
			      "flaskId": 22854,
			    },
			    "distanceFromTarget": 5,
			    "dpsWarrior": {
			      "options": {
			        "classOptions": {
			          "startingRage": 40,
			        },
			      },
			    },
			    "equipment": {
			      "items": {
			        "0": {
			          "enchant": 3003,
			          "gems": [
			            32409,
			            28119,
			          ],
			          "id": 29021,
			        },
			        "14": {
			          "enchant": 2673,
			          "id": 28429,
			        },
			      },
			    },
			    "profession1": "Blacksmithing",
			    "race": "RaceOrc",
			    "rotation": {
			      "priorityList": [
			        {
			          "action": {
			            "castSpell": {
			              "spellId": {
			                "spellId": 12294,
			              },
			            },
			          },
			        },
			      ],
			      "type": "TypeAPL",
			    },
			    "talentsString": "33-05",
			  },
			  "raidBuffs": {
			    "bloodlust": true,
			  },
			}
		`);
	});

	it('with a category list loads those alone', async () => {
		expect(await linked({ hash: `#${SETTINGS_LINK}`, search: '?i=gtu' })).toMatchInlineSnapshot(`
			{
			  "epRatios": [
			    1,
			    0,
			    0,
			    0,
			    0,
			    0,
			  ],
			  "epWeightsStats": {
			    "apiVersion": 17,
			    "pseudoStats": {
			      "0": 2.8,
			      "1": 1.5,
			    },
			    "stats": {
			      "0": 1,
			      "1": 0.75,
			      "17": 0.45,
			      "20": 1.5,
			      "21": 0.9,
			      "22": 0.86,
			      "23": 0.2,
			      "24": 1.31,
			    },
			  },
			  "player": {
			    "equipment": {
			      "items": {
			        "0": {
			          "enchant": 3003,
			          "gems": [
			            32409,
			            28119,
			          ],
			          "id": 29021,
			        },
			        "14": {
			          "enchant": 2673,
			          "id": 28429,
			        },
			      },
			    },
			    "talentsString": "33-05",
			  },
			  "settings": {
			    "faction": "Alliance",
			    "filters": {
			      "oneHandedWeapons": true,
			      "twoHandedWeapons": true,
			    },
			    "fixedRngSeed": "7",
			    "iterations": 3000,
			    "language": "en",
			    "phase": 3,
			    "precisionMode": "PrecisionModeIterations",
			    "targetErrorPct": 0.1,
			  },
			}
		`);
	});

	// The exporter writes an empty list, and everything, when nothing is ticked.
	it('with an empty category list loads everything', async () => {
		expect(await linked({ hash: `#${NOTHING_TICKED_LINK}`, search: '?i=' })).toMatchInlineSnapshot(`
			{
			  "debuffs": {
			    "sunderArmor": true,
			  },
			  "encounter": {
			    "apiVersion": 17,
			    "duration": 123,
			    "targets": [
			      {
			        "id": 31146,
			        "level": 73,
			        "mobType": "MobTypeMechanical",
			      },
			    ],
			  },
			  "epRatios": [
			    1,
			    0,
			    0,
			    0,
			    0,
			    0,
			  ],
			  "epWeightsStats": {
			    "apiVersion": 17,
			    "pseudoStats": {
			      "0": 2.8,
			      "1": 1.5,
			    },
			    "stats": {
			      "0": 1,
			      "1": 0.75,
			      "17": 0.45,
			      "20": 1.5,
			      "21": 0.9,
			      "22": 0.86,
			      "23": 0.2,
			      "24": 1.31,
			    },
			  },
			  "partyBuffs": {
			    "drums": "LesserDrumsOfBattle",
			  },
			  "player": {
			    "buffs": {
			      "blessingOfKings": true,
			    },
			    "consumables": {
			      "flaskId": 22854,
			    },
			    "distanceFromTarget": 5,
			    "dpsWarrior": {
			      "options": {
			        "classOptions": {
			          "startingRage": 40,
			        },
			      },
			    },
			    "equipment": {
			      "items": {
			        "0": {
			          "enchant": 3003,
			          "gems": [
			            32409,
			            28119,
			          ],
			          "id": 29021,
			        },
			        "14": {
			          "enchant": 2673,
			          "id": 28429,
			        },
			      },
			    },
			    "profession1": "Blacksmithing",
			    "race": "RaceOrc",
			    "rotation": {
			      "priorityList": [
			        {
			          "action": {
			            "castSpell": {
			              "spellId": {
			                "spellId": 12294,
			              },
			            },
			          },
			        },
			      ],
			      "type": "TypeAPL",
			    },
			    "talentsString": "33-05",
			  },
			  "raidBuffs": {
			    "bloodlust": true,
			  },
			  "settings": {
			    "faction": "Alliance",
			    "filters": {
			      "oneHandedWeapons": true,
			      "twoHandedWeapons": true,
			    },
			    "fixedRngSeed": "7",
			    "iterations": 3000,
			    "language": "en",
			    "phase": 3,
			    "precisionMode": "PrecisionModeIterations",
			    "targetErrorPct": 0.1,
			  },
			}
		`);
	});

	it('from before drums moved to the party buffs keeps its drums', async () => {
		const old = IndividualSimSettings.fromJson({
			apiVersion: 6,
			partyBuffs: {},
			player: { class: 'ClassWarrior', consumables: { drumsId: 351355 }, buffs: {} },
		});
		expect(await linked({ hash: `#${await encodeLinkHash(IndividualSimSettings.toBinary(old))}`, search: '?i=cx' })).toMatchInlineSnapshot(`
			{
			  "partyBuffs": {
			    "drums": "LesserDrumsOfBattle",
			  },
			}
		`);
	});

	it('that does not decode loads nothing', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(await linked({ hash: '#nonsense', search: '' })).toEqual({});
	});
});

describe('a JSON text', () => {
	it('loads the categories it holds', async () => {
		const text = `{
			"apiVersion": 16,
			"player": {
				"apiVersion": 16,
				"class": "ClassWarrior",
				"equipment": { "items": [{ "id": 29021, "enchant": 3003, "gems": [32409, 28119] }, {}] },
				"bonusStats": { "apiVersion": 16, "stats": [], "pseudoStats": [] },
				"talentsString": "33-05",
				"cooldowns": {},
				"rotation": { "type": "TypeAPL", "priorityList": [{ "action": { "castSpell": { "spellId": { "spellId": 12294 } } } }] }
			}
		}`;
		expect(await imported(JSON_IMPORTER, text)).toMatchInlineSnapshot(`
			{
			  "player": {
			    "equipment": {
			      "items": {
			        "0": {
			          "enchant": 3003,
			          "gems": [
			            32409,
			            28119,
			          ],
			          "id": 29021,
			        },
			      },
			    },
			    "rotation": {
			      "priorityList": [
			        {
			          "action": {
			            "castSpell": {
			              "spellId": {
			                "spellId": 12294,
			              },
			            },
			          },
			        },
			      ],
			      "type": "TypeAPL",
			    },
			    "talentsString": "33-05",
			  },
			}
		`);
	});

	it('skips a field and an action it does not know', async () => {
		const text = `{
			"apiVersion": 16,
			"player": {
				"talentsString": "05",
				"futureField": 1,
				"rotation": { "type": "TypeAPL", "priorityList": [{ "action": { "futureAction": {} } }, { "action": { "castSpell": { "spellId": { "spellId": 12294 } } } }] }
			}
		}`;
		expect(await imported(JSON_IMPORTER, text)).toMatchInlineSnapshot(`
			{
			  "player": {
			    "rotation": {
			      "priorityList": [
			        {
			          "action": {},
			        },
			        {
			          "action": {
			            "castSpell": {
			              "spellId": {
			                "spellId": 12294,
			              },
			            },
			          },
			        },
			      ],
			      "type": "TypeAPL",
			    },
			    "talentsString": "05",
			  },
			}
		`);
	});

	// The live site's settings, version 15, name the consumes by fields that are gone.
	it('from before version 17 keeps its consumables', async () => {
		const text = `{
			"apiVersion": 15,
			"player": {
				"apiVersion": 15,
				"class": "ClassWarrior",
				"dpsWarrior": {},
				"consumables": {
					"potId": 22838,
					"flaskId": 22854,
					"conjuredId": 22788,
					"explosiveId": 30217,
					"superSapper": true,
					"goblinSapper": true,
					"ohImbueId": 29453,
					"scrollAgi": true,
					"scrollStr": true
				}
			}
		}`;
		expect((await imported(JSON_IMPORTER, text)).player).toMatchInlineSnapshot(`
			{
			  "consumables": {
			    "conjuredId": 22788,
			    "explosiveId": 23737,
			    "extraIds": [
			      27498,
			      27503,
			      23827,
			      10646,
			    ],
			    "flaskId": 22854,
			    "offensivePotId": 22838,
			    "ohImbueId": 23529,
			  },
			}
		`);
	});

	it('from before drums moved to the party buffs keeps its drums', async () => {
		const text = `{
			"settings": {"iterations": 3000},
			"partyBuffs": {},
			"encounter": {"duration": 123},
			"apiVersion": 6,
			"player": {
				"class": "ClassWarrior",
				"equipment": {"items": [{"id": 29021}]},
				"consumables": {"drumsId": 351355},
				"buffs": {},
				"talentsString": "05",
				"dpsWarrior": {}
			}
		}`;
		expect(await imported(JSON_IMPORTER, text)).toMatchInlineSnapshot(`
			{
			  "encounter": {
			    "apiVersion": 17,
			    "duration": 123,
			  },
			  "epWeightsStats": {
			    "apiVersion": 17,
			    "pseudoStats": {
			      "0": 2.8,
			      "1": 1.5,
			    },
			    "stats": {
			      "0": 1,
			      "1": 0.75,
			      "17": 0.45,
			      "20": 1.5,
			      "21": 0.9,
			      "22": 0.86,
			      "23": 0.2,
			      "24": 1.31,
			    },
			  },
			  "partyBuffs": {
			    "drums": "LesserDrumsOfBattle",
			  },
			  "player": {
			    "equipment": {
			      "items": {
			        "0": {
			          "gems": [
			            0,
			            0,
			          ],
			          "id": 29021,
			        },
			      },
			    },
			    "talentsString": "05",
			  },
			  "settings": {
			    "faction": "Alliance",
			    "filters": {
			      "oneHandedWeapons": true,
			      "twoHandedWeapons": true,
			    },
			    "iterations": 3000,
			    "language": "en",
			    "phase": 3,
			    "precisionMode": "PrecisionModeIterations",
			    "targetErrorPct": 0.1,
			  },
			}
		`);
	});

	it.each(['{}', '{"player":{}}', '{"apiVersion":16,"player":{"class":"ClassWarrior","talentsString":""}}'])(
		'that holds no category is refused: %s',
		async text => {
			await expect(imported(JSON_IMPORTER, text)).rejects.toThrow('import.json.error_nothing_to_import');
		},
	);

	it('that is no JSON is refused', async () => {
		await expect(imported(JSON_IMPORTER, 'nonsense')).rejects.toThrow('import.json.error_invalid_json');
	});
});

// The fields the importer reads from the WowSimsExporter addon's text. The addon writes null for an empty slot and for
// an empty socket.
const ADDON_EXPORT = {
	version: 'v2.0.0',
	class: 'warrior',
	race: 'Orc',
	level: 70,
	talents: '33-05',
	professions: [
		{ name: 'Blacksmithing', level: 375 },
		{ name: 'Engineering', level: 375 },
	],
	gear: { version: 'v2.0.0', items: [{ id: 29021, enchant: 3003, gems: [32409, null] }, null, { id: 28429, enchant: 2673, gems: [null, null] }] },
};

describe('an addon export', () => {
	it('loads the race, professions, talents and gear', async () => {
		expect(await imported(ADDON_IMPORTER, JSON.stringify(ADDON_EXPORT))).toMatchInlineSnapshot(`
			{
			  "player": {
			    "equipment": {
			      "items": {
			        "0": {
			          "enchant": 3003,
			          "gems": [
			            32409,
			            0,
			          ],
			          "id": 29021,
			        },
			        "14": {
			          "enchant": 2673,
			          "gems": [
			            0,
			            0,
			          ],
			          "id": 28429,
			        },
			      },
			    },
			    "profession1": "Blacksmithing",
			    "profession2": "Engineering",
			    "race": "RaceOrc",
			    "talentsString": "33-05",
			  },
			}
		`);
		expect(toast.mock.lastCall![0]).toEqual({ variant: 'success', body: 'import.success' });
	});

	it.each(['', '--'])('without talents (%j) keeps the viewer’s', async talents => {
		expect((await imported(ADDON_IMPORTER, JSON.stringify({ ...ADDON_EXPORT, talents }))).player).not.toHaveProperty('talentsString');
	});

	it('of a lower level says so', async () => {
		toast.mockClear();
		await imported(ADDON_IMPORTER, JSON.stringify({ ...ADDON_EXPORT, level: 60 }));
		expect(toast.mock.calls.map(([options]) => options.body)).toEqual(['import.below_max_level', 'import.success']);
	});
});

it('a Wowhead gear planner link loads the race, talents and gear', async () => {
	expect(await imported(WOWHEAD_GEAR_PLANNER_IMPORTER, 'https://www.wowhead.com/tbc/gear-planner/warrior/orc/A0YEM_Bf8IFAcV09vgB-mSBt15AAbw1tvQ'))
		.toMatchInlineSnapshot(`
		{
		  "player": {
		    "equipment": {
		      "items": {
		        "0": {
		          "enchant": 3003,
		          "gems": [
		            32409,
		            28119,
		          ],
		          "id": 29021,
		        },
		        "14": {
		          "enchant": 2673,
		          "id": 28429,
		        },
		      },
		    },
		    "race": "RaceOrc",
		    "talentsString": "33-05",
		  },
		}
	`);
});

it('a Sixty Upgrades export loads the race, talents and gear', async () => {
	const text = JSON.stringify({
		character: { gameClass: 'WARRIOR', race: 'ORC' },
		talents: [{ spellId: 12282 }],
		items: [
			{ id: 29021, name: 'Warbringer Battle-Helm', enchant: { id: 3003 }, gems: [{ id: 32409 }, { id: 28119 }] },
			{ id: 28429, name: 'Lionheart Champion', enchant: { id: 2673 } },
		],
	});
	expect(await imported(SIXTY_UPGRADES_IMPORTER, text)).toMatchInlineSnapshot(`
		{
		  "player": {
		    "equipment": {
		      "items": {
		        "0": {
		          "enchant": 3003,
		          "gems": [
		            32409,
		            28119,
		          ],
		          "id": 29021,
		        },
		        "14": {
		          "enchant": 2673,
		          "id": 28429,
		        },
		      },
		    },
		    "race": "RaceOrc",
		    "talentsString": "1",
		  },
		}
	`);
});
