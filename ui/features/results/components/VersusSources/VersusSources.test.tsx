import { MobType, Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import { type DamageLog, Entity, type VersusLog } from '@sim/proto/combat_log';
import { render } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { VersusSources } from './VersusSources';

const action = (name: string) => ({ name, iconUrl: '', toString: () => name }) as unknown as VersusLog['sources'][number]['actionId'];
const MARK = action('Mark of the Champion');
const TROLL = action('Beast Slaying');

const hit = (targetIndex: number, versus?: VersusLog) =>
	({ kind: 'damage', target: new Entity('', '', targetIndex, true, false), versus }) as unknown as DamageLog;

const undead: VersusLog = {
	mobType: MobType.MobTypeUndead,
	sources: [{ actionId: MARK, effect: { kind: 'stat', stat: Stat.StatAttackPower, amount: 150 } }],
};
const beast: VersusLog = { mobType: MobType.MobTypeBeast, sources: [{ actionId: TROLL, effect: { kind: 'damage', multiplier: 1.05 } }] };

const lines = (logs: Array<DamageLog>) =>
	Array.from(render(<VersusSources logs={logs} />).container.querySelectorAll('[data-testid="versus-sources"]')).map(group =>
		Array.from(group.children).map(child => child.textContent),
	);

describe('VersusSources', () => {
	beforeAll(() => i18n.addResourceBundle('en', 'translation', english, true, true));
	afterAll(() => i18n.removeResourceBundle('en', 'translation'));

	it('lists each mob type a hit took a bonus against once, with every source and effect once', () => {
		expect(lines([hit(0, undead), hit(0, undead)])).toEqual([['Versus Undead', 'Mark of the Champion +150 Attack Power']]);
	});

	it('names the targets only when the hits landed on more than one', () => {
		expect(lines([hit(0, undead), hit(1, beast), hit(2)])).toEqual([
			['Versus Undead [Target 1]', 'Mark of the Champion +150 Attack Power'],
			['Versus Beast [Target 2]', 'Beast Slaying ×1.05 damage'],
		]);
	});

	it('renders nothing when no hit took a versus bonus', () => {
		expect(lines([hit(0)])).toEqual([]);
	});
});
