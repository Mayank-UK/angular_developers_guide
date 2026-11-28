import { HttpClient } from '@angular/common/http';
import { inject, InjectionToken } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { APP_CONFIG } from '../../../core/di/tokens';
import { ServerException } from '../../../core/error-handling/exceptions';
import { toAppException } from '../../../core/error-handling/http-error';
import type { AppConfig } from '../../../core/config/app-config';
import { postDtoFromJson, type PostDTO } from './post.dto';

/**
 * PostsApi — the transport contract for reading posts from the network.
 * An abstract class (not an interface) so it can act as a DI token directly;
 * the binding is chosen from `AppConfig.wiring` in `posts.providers.ts`:
 *
 *   remote: 'fake' → FakePostsApi (dev failure injection, no backend)
 *   remote: 'live' → PostsApiService (HttpClient through the app interceptors)
 */
export abstract class PostsApi {
  abstract getPosts(): Promise<PostDTO[]>;
}

/**
 * PostsApiService — the live implementation wrapping `HttpClient`. The retry
 * interceptor upstream already converts exhausted transient HttpErrorResponses
 * into typed exceptions; `toAppException` here guarantees a typed throw for
 * anything else (unexpected non-HTTP failures, malformed payloads).
 */
export class PostsApiService extends PostsApi {
  private readonly http = inject(HttpClient);
  private readonly config: AppConfig = inject(APP_CONFIG);

  override async getPosts(): Promise<PostDTO[]> {
    try {
      const data = await firstValueFrom(
        this.http.get<unknown>(`${this.config.apiBaseUrl}/posts`),
      );
      if (!Array.isArray(data)) {
        throw new ServerException('Expected a list of posts');
      }
      return (data as Record<string, unknown>[]).map((item) =>
        postDtoFromJson(item),
      );
    } catch (e) {
      throw toAppException(e);
    }
  }
}
