import { inject } from '@angular/core';
import { ScenarioService } from '../../../core/scenario/scenario.service';
import {
  NetworkException,
  ServerException,
  TimeoutException,
} from '../../../core/error-handling/exceptions';
import type { PostDTO } from './post.dto';
import { PostsApi } from './posts-api';

/**
 * FakePostsApi — dev-only stand-in for the live remote transport. Returns
 * canned data after a small delay and throws typed exceptions based on the
 * live scenario toggles held by `ScenarioService` (which the Exception-handling
 * and API-handling screens can flip at runtime). This is the failure-injection
 * teaching mechanism: no backend needed to drive the error paths.
 */
export class FakePostsApi extends PostsApi {
  private readonly scenario = inject(ScenarioService);

  private readonly posts: PostDTO[] = [
    { id: 1, title: 'Fake post', body: 'From fake API' },
    {
      id: 2,
      title: 'Folders by feature',
      body: 'Core singletons, shared UI primitives, and feature-scoped data access.',
    },
    {
      id: 3,
      title: 'Typed errors, thrown',
      body: 'Data access throws; the component catches and decides the presentation.',
    },
  ];

  override async getPosts(): Promise<PostDTO[]> {
    await delay(600);
    // Priority matches ScenarioService.apiScenario(): timeout > network > server.
    if (this.scenario.shouldInjectTimeout()) {
      throw new TimeoutException('Simulated request timed out');
    }
    if (this.scenario.shouldInjectNetworkFailure()) {
      throw new NetworkException('Simulated no internet connection');
    }
    if (this.scenario.shouldInjectServerFailure()) {
      throw new ServerException('Simulated server returned 500');
    }
    return [...this.posts];
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
