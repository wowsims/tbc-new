import { Player } from '@generated/proto/api';
import { APLRotation } from '@generated/proto/apl';
import { Class, Cooldowns, Spec } from '@generated/proto/common';
import { IndividualSimSettings, SimlDiagnostic, SimlParseResult } from '@generated/proto/ui';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// The addon importer asks GitHub for its version when its module loads. Answered offline here, in
// `vi.hoisted` so it runs before the imports, no request is left open when the window closes.
vi.hoisted(() => {
	(globalThis as unknown as { fetch: unknown }).fetch = () => Promise.reject(new Error('offline'));
});

import { renderWithHost } from '@testing/react';

const parseSiml = vi.hoisted(() => vi.fn());
vi.mock('../../siml_client', async importOriginal => ({ ...(await importOriginal<typeof import('../../siml_client')>()), parseSiml }));

import { SimlRotationImporterDialog } from './SimlImporterDialog';

describe('the SIML rotation importer dialog', () => {
	const importText = (text: string) => {
		const fromProto = vi.fn();
		const toProto = () => IndividualSimSettings.create({ player: Player.create() });
		renderWithHost(<SimlRotationImporterDialog open onOpenChange={() => {}} />, {
			player: {
				getSpec: () => Spec.SpecHunter,
				getClass: () => Class.ClassHunter,
				getSimpleCooldowns: () => Cooldowns.create(),
				setSimpleCooldowns: () => {},
			},
			toProto,
			fromProto,
		});
		fireEvent.input(screen.getByTestId('importer-textarea'), { target: { value: text } });
		fireEvent.click(screen.getByTestId('import-button'));
		return fromProto;
	};

	it('imports the rotation the text holds, and nothing else', async () => {
		const rotation = APLRotation.fromJson({ type: 'TypeAPL', priorityList: [{ action: { castSpell: { spellId: { spellId: 2643 } } } }] });
		parseSiml.mockResolvedValue(
			SimlParseResult.create({
				settings: IndividualSimSettings.create({ player: Player.create({ rotation }) }),
				spec: Spec.SpecHunter,
				categories: ['r'],
			}),
		);
		const fromProto = importText('siml 1\nspec hunter\n\npriority:\n  cast multi_shot\n');
		await waitFor(() => expect(fromProto).toHaveBeenCalledWith(expect.anything(), [SimSettingCategories.Rotation]));
		expect(parseSiml).toHaveBeenLastCalledWith(expect.anything(), 'rotation.apl.siml', 'siml 1\nspec hunter\n\npriority:\n  cast multi_shot\n');
	});

	it('lists a name that does not read at its line and column, under the text', async () => {
		const message = 'no spell is named multi_shto; did you mean multi_shot?';
		parseSiml.mockResolvedValue(
			SimlParseResult.create({
				diagnostics: [SimlDiagnostic.create({ startLine: 5, startCol: 8, endLine: 5, endCol: 18, code: 'unknown-name', message })],
			}),
		);
		const fromProto = importText('siml 1\nspec hunter\n\npriority:\n  cast multi_shto\n');
		const problems = await screen.findByTestId('importer-problems');
		expect(problems.querySelector('li')!.textContent).toBe('5:8 no spell is named multi_shto; did you mean multi_shot?');
		expect(fromProto).not.toHaveBeenCalled();
	});
});
