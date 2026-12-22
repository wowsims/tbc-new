import { createContext } from 'react';

import type { SortableController } from '../hooks/useSortable';

/** The drag controller of the topmost sortable root, which the roots nested under it share. */
export const SortableContext = createContext<SortableController | null>(null);
