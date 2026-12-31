import { APLValue } from '@generated/proto/apl';
import { randomUUID } from '@sim/utils/misc';

/** The `value` of a constant. */
export const constantOf = (val: string) => ({ oneofKind: 'const' as const, const: { val } });

/** A value with a uuid of its own, which the sim keys its validations by. */
export const newAplValue = (value?: APLValue['value']) => APLValue.create({ uuid: { value: randomUUID() }, value });
