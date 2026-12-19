import { CompressionStream, DecompressionStream } from 'node:stream/web';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(cleanup);

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The analytics snippet is loaded by index_template.html, so `gtag` exists in a real page but not
// here. Tab activation reports a page view, and an analytics call must never decide navigation.
(globalThis as unknown as { gtag: () => void }).gtag = () => {};

// The vm pool's context has Node's stream classes but not the compression ones that share links use.
Object.assign(globalThis, { CompressionStream, DecompressionStream });
