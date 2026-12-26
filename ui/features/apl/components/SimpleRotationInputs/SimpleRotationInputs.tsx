import { ConnectedInput } from '@features/inputs/components/ConnectedInput';
import { IconInputRows } from '@features/settings/components/OptionRows/IconInputRows';
import { usePlayer, useSpecConfig } from '@sim/context/SimHostContext';

/**
 * The simple-rotation block: the spec's icon inputs, then its other ones.
 *
 * `inline` on `ConnectedInput` lays each input out on a copy of its config, so the spec object is
 * never written.
 */
export const SimpleRotationInputs = () => {
	const player = usePlayer();
	const config = useSpecConfig();

	return (
		<>
			<IconInputRows player={player} inputs={config.rotationIconInputs ?? []} />
			{(config.rotationInputs?.inputs ?? []).map((input, index) => (
				<ConnectedInput key={index} config={input} inline />
			))}
		</>
	);
};
