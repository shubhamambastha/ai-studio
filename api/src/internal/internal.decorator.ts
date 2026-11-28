import { SetMetadata } from '@nestjs/common';

export const INTERNAL = 'internal';
/** Marks a route for the worker: it needs X-Internal-Token, not the owner's cookie, and no Origin header. */
export const Internal = () => SetMetadata(INTERNAL, true);
