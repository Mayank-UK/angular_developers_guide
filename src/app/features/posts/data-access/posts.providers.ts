import {
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
} from '@angular/core';
import type { AppConfig } from '../../../core/config/app-config';
import { Logger } from '../../../core/config/logger';
import { APP_CONFIG } from '../../../core/di/tokens';
import { FakePostsApi } from './fake-posts-api';
import { FakePostsDb } from './fake-posts-db';
import { PostsApi, PostsApiService } from './posts-api';
import { PostsDb, PostsDbService } from './posts-db';

/**
 * Value-based introspection of what the DI graph actually wired, so UI readouts
 * (e.g. the Dependency-management screen) can show "fake" vs "live" without
 * `instanceof`-checking concrete classes.
 */
export function getWiring(config: AppConfig): {
  remote: 'fake' | 'live';
  db: 'fake' | 'live';
} {
  return { remote: config.wiring.remote, db: config.wiring.db };
}

/**
 * providePosts — the composition root for the posts feature. Registers
 * `APP_CONFIG` and the `Logger`, then binds the POSTS_API / POSTS_DB contracts
 * to their fake-vs-live implementations based on `config.wiring`:
 *
 *   remote: 'fake' → FakePostsApi      | 'live' → PostsApiService (HttpClient)
 *   db:     'fake' → FakePostsDb       | 'live' → PostsDbService (Dexie)
 *
 * HttpClient is intentionally NOT provided here: the fake path needs no HTTP,
 * and the live path consumes `provideHttpClient(...)` registered in
 * `app.config.ts` (which also installs the retry interceptor).
 */
export function providePosts(config: AppConfig): EnvironmentProviders {
  const useFakeRemote = config.wiring.remote === 'fake';
  const useFakeDb = config.wiring.db === 'fake';

  return makeEnvironmentProviders([
    { provide: APP_CONFIG, useValue: config },
    {
      provide: Logger,
      useFactory: () => new Logger(config.name, !config.production),
    },
    {
      provide: PostsApi,
      useFactory: () =>
        useFakeRemote ? inject(FakePostsApi) : inject(PostsApiService),
    },
    ...(useFakeRemote ? [FakePostsApi] : [PostsApiService]),
    {
      provide: PostsDb,
      useFactory: () => (useFakeDb ? inject(FakePostsDb) : inject(PostsDbService)),
    },
    ...(useFakeDb ? [FakePostsDb] : [PostsDbService]),
  ]);
}
