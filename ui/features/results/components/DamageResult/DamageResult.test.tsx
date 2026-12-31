import type { SpellSchool as SpellSchoolValue } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { DamageLog, Entity } from '@sim/proto/combat_log';
import { render } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { DamageResult } from './DamageResult';

const target = { name: 'Boss', ownerName: '', index: 0, isTarget: true, isPet: false } as Entity;

const damage = (extra: Partial<DamageLog>) =>
	({ kind: 'damage', outcome: 'hit', effect: 'damage', amount: 1234.5, resist: 0, tick: false, target, spellSchool: null, ...extra }) as DamageLog;

// The line is a locale string with the target and amount spliced in as elements, which only exist once
// the string resolves. The test setup loads no locale, so this suite loads the English one.
beforeAll(() => {
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

describe('DamageResult', () => {
	it('names the outcome, the target and the amount with its school', () => {
		const { container } = render(
			<DamageResult
				log={damage({
					outcome: 'crit', // `spellSchoolNames` is keyed on the bitmask enum in `names.ts` (1 is Physical), which is not the generated one the log declares.
					spellSchool: 1 as SpellSchoolValue,
				})}
			/>,
		);

		expect(container.textContent).toBe('Crit [Target 1] for 1234.50 damage (Physical).');
	});

	// A periodic hit reads as a Tick, but a periodic crit still reads as a Crit.
	it('calls a periodic plain hit a Tick and leaves a periodic crit alone', () => {
		expect(render(<DamageResult log={damage({ tick: true })} />).container.textContent).toContain('Tick');
		expect(render(<DamageResult log={damage({ tick: true, outcome: 'crit' })} />).container.textContent).toContain('Crit');
	});

	it('names a crit the target suppressed', () => {
		expect(render(<DamageResult log={damage({ outcome: 'suppressed-crit' })} />).container.textContent).toBe(
			'Suppressed Crit [Target 1] for 1234.50 damage.',
		);
	});

	it('reports healing and shielding as health rather than as an outcome', () => {
		const healed = render(<DamageResult log={damage({ effect: 'healing' })} />).container;
		// The double space is intentional: 'Healed ' already ends in one.
		expect(healed.textContent).toBe('Healed  [Target 1] for 1234.50 health.');

		expect(render(<DamageResult log={damage({ effect: 'shielding' })} />).container.textContent).toBe('Shielded  [Target 1] for 1234.50 health.');
	});

	it('prints a partial resist after the amount', () => {
		expect(render(<DamageResult log={damage({ resist: 50 })} />).container.textContent).toBe('Hit [Target 1] for 1234.50 damage (50% Resist).');
	});

	// A miss carries no amount clause at all, so printing "for 0.00 damage" would be a fabrication.
	it('stops after the target on a miss, a dodge and a parry', () => {
		for (const outcome of ['miss', 'dodge', 'parry'] as const) {
			const { container } = render(<DamageResult log={damage({ outcome, effect: null, amount: 0 })} />);
			expect(container.textContent).toBe(`${outcome[0].toUpperCase()}${outcome.slice(1)} [Target 1]`);
			expect(container.querySelector('strong')).toBeNull();
		}
	});

	it('names a channel start and prints no amount for it', () => {
		const { container } = render(<DamageResult log={damage({ channelStart: true, amount: 0, effect: null })} />);
		expect(container.textContent).toBe('Channel Start [Target 1]');
		expect(container.querySelector('strong')).toBeNull();
	});
});
