import type { BooleanPickerOptions } from '@ui-kit/BooleanPicker';

import type { InputConfig } from '../../input';

export type BooleanPickerConfig<ModObject> = InputConfig<ModObject, boolean> & Pick<BooleanPickerOptions, 'reverse'> & { id: string };
