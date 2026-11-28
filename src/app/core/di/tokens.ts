import { InjectionToken } from '@angular/core';
import type { AppConfig } from '../config/app-config';

/**
 * APP_CONFIG — the typed, frozen application configuration (built from the
 * active environment file by `createAppConfig`, registered by `providePosts`
 * at the root). Anything that needs the environment reads it via
 * `inject(APP_CONFIG)`.
 *
 * The posts feature's fake-vs-live contracts are NOT tokens here — they are
 * abstract classes (`PostsApi` / `PostsDb`) bound in
 * `features/posts/data-access/posts.providers.ts`, the idiomatic Angular
 * class-based DI shape.
 */
export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG');
