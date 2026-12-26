import { ActionId } from '@sim/proto/action_id';
import { render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useActionIdTooltip } from './useActionIdTooltip';
import { useTalentTooltipAnchor } from './useTalentTooltipAnchor';

const fireball = ActionId.fromSpellId(27070);

const ActionProbe = ({ actionId, aura }: { actionId: ActionId | null; aura?: boolean }) => <a {...useActionIdTooltip(actionId, aura)} />;
const TalentProbe = ({ spellId }: { spellId: number }) => <a {...useTalentTooltipAnchor(spellId)} />;

const anchorOf = (container: HTMLElement) => container.querySelector('a')!;

describe('useActionIdTooltip', () => {
	it('opens the spell’s Wowhead tooltip, and none without an action', async () => {
		const anchor = anchorOf(render(<ActionProbe actionId={fireball} />).container);
		await waitFor(() => expect(anchor.dataset.wowhead).toContain('spell=27070'));

		expect(anchorOf(render(<ActionProbe actionId={null} />).container).hasAttribute('data-wowhead')).toBe(false);
	});

	it('asks for the aura of a buff', async () => {
		const makeTooltip = vi.spyOn(ActionId, 'makeSpellTooltipData').mockResolvedValueOnce('spell=27070&buff=1');
		const anchor = anchorOf(render(<ActionProbe actionId={fireball} aura />).container);

		expect(makeTooltip).toHaveBeenCalledWith(27070, { useBuffAura: true });
		await waitFor(() => expect(anchor.dataset.wowhead).toBe('spell=27070&buff=1'));
	});
});

describe('useTalentTooltipAnchor', () => {
	it('follows the spell of the rank the talent is at', async () => {
		const { container, rerender } = render(<TalentProbe spellId={11069} />);
		await waitFor(() => expect(anchorOf(container).dataset.wowhead).toContain('spell=11069'));

		rerender(<TalentProbe spellId={12338} />);
		await waitFor(() => expect(anchorOf(container).dataset.wowhead).toContain('spell=12338'));
	});
});
