import { LOCAL_STORAGE_PREFIX } from '@sim/constants/other';

// The one storage-key suffix ui/app owns; the other seven live in @sim/state/storage_keys and
// @sim/state/persistence. TBC-only: no MoP picker persists a filter.
export const PRESET_FILTER_STORAGE_KEY = '__presetFilters__';
export const PRESET_BUILDS_COLLAPSED_STORAGE_KEY = '__presetBuildsCollapsed__';
// Without the spec prefix: the tour opens by itself once per browser, on whichever spec page comes first.
export const ONBOARDING_STORAGE_KEY = `${LOCAL_STORAGE_PREFIX}_onboarding`;
