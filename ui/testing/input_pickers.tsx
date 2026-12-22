import { ConnectedIconInput } from '@features/inputs/components/ConnectedIconInput';
import { ConnectedInput } from '@features/inputs/components/ConnectedInput';
import type { IconInputConfig } from '@features/inputs/icon_inputs';
import type { Player } from '@sim/player/player';
import type { InputConfig } from '@sim/spec_config';
import { act, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// The one place that knows which component draws an input config and how its markup is read.

export const drawIconInput = (player: Player<any>, config: IconInputConfig<Player<any>, any>) => <ConnectedIconInput modObject={player} config={config} />;

export const drawInput = (config: InputConfig<Player<any>>) => <ConnectedInput config={config} />;

export const isEnumTrigger = (element: HTMLElement) => element.dataset.testid === 'icon-enum-picker-root';

// An item swap slot shares the icon picker's test id, on a div.
const ICON = 'a[data-testid="icon-picker-root"]';
const ENUM = '[data-testid="icon-enum-picker-root"]';
export const iconAnchor = (container: HTMLElement) => container.querySelector<HTMLElement>(ICON);
export const enumTrigger = (container: HTMLElement) => container.querySelector<HTMLElement>(ENUM);

/** Every icon toggle and icon menu drawn in `container`, in order. */
export const iconInputs = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>(`${ICON}, ${ENUM}`)];

export const improvedBadge = (container: HTMLElement, n: 1 | 2) => container.querySelector<HTMLElement>(`[data-testid="icon-input-improved${n}"]`);
const swatchText = (container: HTMLElement) => container.querySelector('.ui-icon-swatch-text')?.textContent ?? '';
export const counterText = swatchText;
export const pickedText = swatchText;

export const openEnumMenu = async (trigger: HTMLElement) => {
	await act(async () => {
		fireEvent.mouseEnter(trigger);
		fireEvent.mouseMove(trigger);
	});
	return [...document.querySelectorAll<HTMLElement>('[data-testid="icon-enum-picker-menu"] [data-testid="icon-enum-option"]')];
};

export const toggleBoolean = (container: HTMLElement) => act(async () => void fireEvent.click(container.querySelector('[role="checkbox"]')!));

export const booleanShown = (container: HTMLElement) => container.querySelector('[role="checkbox"]')!.getAttribute('aria-checked')!;

export const typeNumber = (container: HTMLElement, text: string) =>
	act(async () => {
		const input = container.querySelector('input')!;
		fireEvent.input(input, { target: { value: text } });
		fireEvent.change(input);
	});

export const numberShown = (container: HTMLElement) => container.querySelector('input')!.value;

export const chooseOption = async (container: HTMLElement, index: number) => {
	await userEvent.click(within(container).getByRole('combobox'));
	await userEvent.click(within(document.body).getAllByRole('option')[index]);
};

export const choiceShown = (container: HTMLElement) => within(container).getByRole('combobox').textContent ?? '';
