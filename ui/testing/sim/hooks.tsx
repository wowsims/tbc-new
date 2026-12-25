import { ActionId } from '@sim/proto/action_id';
import { vi } from 'vitest';

/** A filled ActionId as fill() returns one: same id fields, plus name and iconUrl. */
export const filled = (actionId: ActionId, name: string, iconUrl: string) =>
	Object.assign(Object.create(ActionId.prototype), actionId, { name, iconUrl }) as ActionId;

/** Fills every ActionId at once, with an icon and the name `nameOf` gives it. */
export const fillNames = (nameOf = (id: ActionId) => (id.itemId ? `Item ${id.itemId}` : `Spell ${id.spellId}`)) =>
	vi.spyOn(ActionId.prototype, 'fill').mockImplementation(function (this: ActionId) {
		return Promise.resolve(filled(this, nameOf(this), 'icon.jpg'));
	});

/** Holds every `ActionId.fill` open; the test settles each one through `resolvers`, in call order. */
export const deferFill = () => {
	const resolvers: Array<(value: ActionId) => void> = [];
	const spy = vi.spyOn(ActionId.prototype, 'fill').mockImplementation(function (this: ActionId) {
		return new Promise<ActionId>(resolve => resolvers.push(resolve));
	});
	return { spy, resolvers };
};
