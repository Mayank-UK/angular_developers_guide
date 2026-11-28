import { inject } from '@angular/core';
import { ScenarioService } from '../../../core/scenario/scenario.service';
import { AppDatabaseException } from '../../../core/error-handling/exceptions';
import type { PostDTO } from './post.dto';
import { PostsDb } from './posts-db';

/**
 * FakePostsDb — dev-only in-memory implementation of the posts cache. Lets the
 * Database-handling and Exception-handling screens simulate cache write/read
 * failures without a real IndexedDB store.
 *
 * Uses the single `injectDbFailure` toggle for both reads and writes (the
 * Angular environment exposes one DB failure flag).
 */
export class FakePostsDb extends PostsDb {
  private readonly scenario = inject(ScenarioService);
  private store: PostDTO[] = [];

  override async insertPosts(posts: PostDTO[]): Promise<void> {
    await delay(100);
    if (this.scenario.shouldInjectDbFailure()) {
      throw new AppDatabaseException('Simulated cache write failed');
    }
    this.store = [...posts];
  }

  override async getPosts(): Promise<PostDTO[]> {
    await delay(100);
    if (this.scenario.shouldInjectDbFailure()) {
      throw new AppDatabaseException('Simulated cache read failed');
    }
    return [...this.store];
  }

  override async clearPosts(): Promise<void> {
    await delay(100);
    this.store = [];
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
