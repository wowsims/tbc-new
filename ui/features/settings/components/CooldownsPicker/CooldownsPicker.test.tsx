import { Cooldown, Cooldowns } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { ActionId } from '@sim/proto/action_id';
import { createSimStore, patchKeyed, PLAYER_FIELDS, type PlayerSlice, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAvailableCooldowns } from '../../hooks/useAvailableCooldowns';
import { CooldownsPicker } from './CooldownsPicker';

const source = vi.hoisted(() => {
	const listeners = new Set<() => void>();
	return {
		listeners,
		subscribe: (onChange: () => void) => {
			listeners.add(onChange);
			return () => listeners.delete(onChange);
		},
		notify: () => listeners.forEach(listener => listener()),
	};
});

vi.mock('@sim/state/subscriptions', async () => (await import('@testing/sim/subscriptions')).mockSubscriptions(source.subscribe));
vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

const NAMES: Record<number, string> = { 1: 'Recklessness', 2: 'Skull Banner', 3: 'Avatar' };

const majorCooldown = (spellId: number) => ({ id: ActionId.fromSpellId(spellId), data: { isMajorCooldown: true } });

const cooldownFor = (spellId: number, timings: Array<number> = []) => Cooldown.create({ id: ActionId.fromSpellId(spellId).toProto(), timings });

let stored: Cooldowns;
let spells: Array<ReturnType<typeof majorCooldown>>;
let player: any;

const KEY = 5;

const setup = (initial: Array<Cooldown>, available = [1, 2, 3]) => {
	source.listeners.clear();
	stored = Cooldowns.create({ cooldowns: initial });
	spells = available.map(majorCooldown);
	const store = createSimStore();
	seedKeyed(store, 'players', KEY, { v: zeroVersions(PLAYER_FIELDS) } as unknown as PlayerSlice);
	player = {
		hiddenMCDs: [],
		sim: { store },
		storeKey: KEY,
		getMetadata: () => ({ getSpells: () => spells }),
		getSimpleCooldowns: () => Cooldowns.clone(stored),
		setSimpleCooldowns: (next: Cooldowns) => {
			stored = next;
			patchKeyed(store, 'players', KEY, {}, ['rotation']);
			source.notify();
		},
	};
};

const mount = (block = document.createElement('div')) => {
	document.body.appendChild(block);
	render(
		<SimHostProvider host={{ player } as never}>
			<CooldownsPicker />
		</SimHostProvider>,
		{ container: block },
	);
	return block;
};

const rows = () => Array.from(document.querySelectorAll('[data-testid="cooldown-picker"]'));
const picks = () => rows().map(row => within(row as HTMLElement).getByRole('combobox').textContent);
const deleteButton = (index: number) => rows()[index].querySelector('[data-testid="delete-cooldown"]') as HTMLButtonElement;
const timingsInput = (index: number) => rows()[index].querySelector('[data-testid="number-list-picker-input"]') as HTMLInputElement;

let resolveFill = false;

beforeEach(() => {
	resolveFill = false;
	// A filled ActionId as fill() returns one, for the tests that read a name. Everywhere else
	// fill() never settles, so no test touches the network and none updates state after its own body.
	vi.spyOn(ActionId.prototype, 'fill').mockImplementation(function (this: ActionId) {
		if (!resolveFill) return new Promise<ActionId>(() => {});
		return Promise.resolve(Object.assign(Object.create(ActionId.prototype), this, { name: NAMES[this.spellId] ?? '', iconUrl: 'icon.jpg' }) as ActionId);
	});
});

describe('CooldownsPicker', () => {
	it('names the cooldown of each row, one that is no longer available too', async () => {
		resolveFill = true;
		setup([cooldownFor(3), cooldownFor(1)], [1, 2]);
		mount();
		await act(async () => {});

		expect(picks()).toEqual(['Avatar', 'Recklessness']);
	});

	it('adds the cooldown picked in the last list', async () => {
		resolveFill = true;
		setup([cooldownFor(1, [10])]);
		mount();
		await act(async () => {});

		await userEvent.click(screen.getByRole('combobox', { name: 'rotation_tab.cooldowns.add' }));
		await userEvent.click(await screen.findByRole('option', { name: 'Skull Banner' }));

		expect(stored.cooldowns).toEqual([cooldownFor(1, [10]), cooldownFor(2)]);
		expect(picks()).toEqual(['Recklessness', 'Skull Banner']);
	});

	it('keeps the timings of a row when its own cooldown is picked again', async () => {
		resolveFill = true;
		setup([cooldownFor(1, [10])]);
		mount();
		await act(async () => {});

		await userEvent.click(within(rows()[0] as HTMLElement).getByRole('combobox'));
		await userEvent.click(await screen.findByRole('option', { name: 'Recklessness' }));

		expect(stored.cooldowns).toEqual([cooldownFor(1, [10])]);
	});

	it('deletes the row that was clicked rather than the last one', () => {
		setup([cooldownFor(1), cooldownFor(2), cooldownFor(3)]);
		mount();

		act(() => {
			fireEvent.click(deleteButton(0));
		});

		expect(stored.cooldowns.map(cooldown => cooldown.id!.rawId)).toEqual([2, 3].map(id => ActionId.fromSpellId(id).toProto().rawId));
		expect(rows()).toHaveLength(2);
	});

	it('grows and shrinks with the stored list', () => {
		setup([cooldownFor(1)]);
		mount();
		expect(rows()).toHaveLength(1);

		act(() => {
			player.setSimpleCooldowns(Cooldowns.create({ cooldowns: [cooldownFor(1), cooldownFor(2)] }));
		});
		expect(rows()).toHaveLength(2);
	});

	it('shows the stored timings of its own row', () => {
		setup([cooldownFor(1, [10, 20]), cooldownFor(2, [30])]);
		mount();

		expect([timingsInput(0).value, timingsInput(1).value]).toEqual(['10,20', '30']);
	});

	it('re-reads the available cooldowns when the spec metadata changes', () => {
		setup([], []);
		const { result } = renderHook(() => useAvailableCooldowns(), {
			wrapper: ({ children }) => <SimHostProvider host={{ player } as never}>{children}</SimHostProvider>,
		});
		expect(result.current).toHaveLength(0);

		act(() => {
			spells = [majorCooldown(1)];
			source.notify();
		});
		expect(result.current).toHaveLength(1);
	});

	it('anchors every delete button to one shared tooltip', () => {
		setup([cooldownFor(1), cooldownFor(2)]);
		mount();

		const ids = rows().map(row => deleteButton(rows().indexOf(row)).getAttribute('data-tooltip-id'));
		expect(new Set(ids).size).toBe(1);
		expect(ids[0]).toBeTruthy();
	});
});
