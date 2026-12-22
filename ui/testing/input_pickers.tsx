import { InputPicker } from '@features/settings/components/InputPicker';
import type { Player } from '@sim/player/player';
import type { InputConfig } from '@sim/spec_config';
import { act, fireEvent } from '@testing-library/react';
import type { IconInputConfig } from '@ui-kit/icon_inputs';
import { IconEnumPicker } from '@ui-kit/IconEnumPicker';
import { IconPicker } from '@ui-kit/IconPicker';

// The one place that knows which component draws an input config and how its markup is read.

export const drawIconInput = (player: Player<any>, config: IconInputConfig<Player<any>, any>) =>
	config.type === 'icon' ? <IconPicker modObject={player} config={config} /> : <IconEnumPicker modObject={player} config={config} />;

export const drawInput = (config: InputConfig<Player<any>>) => <InputPicker config={config} />;

export const isEnumTrigger = (element: HTMLElement) => element.dataset.testid === 'icon-enum-picker-button';

export const iconAnchor = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-testid="icon-picker-button"]');
export const enumTrigger = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-testid="icon-enum-picker-button"]');

/** Every icon toggle and icon menu drawn in `container`, in order. An item swap slot shares their markup and is left out. */
export const iconInputs = (container: HTMLElement) => [
	...container.querySelectorAll<HTMLElement>('[data-testid="icon-picker-button"]:not(.size-16), [data-testid="icon-enum-picker-button"]'),
];

export const improvedBadge = (container: HTMLElement, n: 1 | 2) => container.querySelector<HTMLElement>(`[data-testid="icon-input-improved${n}"]`);
export const counterText = (container: HTMLElement) => container.querySelector('[data-testid="icon-picker-label"]')?.textContent ?? '';
export const pickedText = (container: HTMLElement) => container.querySelector('[data-testid="form-label"]:last-of-type')?.textContent ?? '';

export const openEnumMenu = async (trigger: HTMLElement) => {
	await act(async () => {
		fireEvent.mouseEnter(trigger);
		fireEvent.mouseMove(trigger);
	});
	return [...document.querySelectorAll<HTMLElement>('[data-testid="icon-enum-picker-menu"] [data-testid="icon-picker-button"]')];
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

export const chooseOption = (container: HTMLElement, index: number) =>
	act(async () => {
		const select = container.querySelector('select')!;
		fireEvent.change(select, { target: { value: select.options[index].value } });
	});

export const choiceShown = (container: HTMLElement) => {
	const select = container.querySelector('select')!;
	return select.options[select.selectedIndex]?.textContent ?? '';
};
