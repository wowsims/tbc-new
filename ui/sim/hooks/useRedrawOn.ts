import { type StoreField, useStoreField } from './useStoreField';
import { useStoreSubscribe } from './useStoreSubscribe';

/** Renders the component again on every notification of `fields`, for one that reads the model in its render body. */
export const useRedrawOn = (fields: ReadonlyArray<StoreField>) => void useStoreSubscribe(useStoreField(fields)!, () => ({}));
