import Dexie, { type Table } from 'dexie';
import { inject, InjectionToken } from '@angular/core';
import { AppDatabaseException } from '../../../core/error-handling/exceptions';
import { stringify } from '../../../core/error-handling/stringify';
import { postDtoFromJson, type PostDTO } from './post.dto';

/**
 * PostsDb — the local persistence contract for the posts cache. An abstract
 * class so it can act as a DI token directly; the binding is chosen from
 * `AppConfig.wiring` in `posts.providers.ts`:
 *
 *   db: 'fake' → FakePostsDb (in-memory, reads ScenarioService)
 *   db: 'live' → PostsDbService (IndexedDB via Dexie)
 *
 * Dexie stores plain JSON-shaped objects directly, so PostDTO is both the
 * in-memory and on-disk shape. Per-table access lives in the small PostDao
 * helper at the bottom of this file.
 *
 * Safety: Dexie/IndexedDB may be unavailable in some contexts (e.g. a Node/jsdom
 * test run without `fake-indexeddb`). `PostsDbService` detects that (via
 * `typeof indexedDB`) and degrades to an in-memory store instead of throwing at
 * construction, so DI never blows up when the DB engine is absent.
 */
export abstract class PostsDb {
  abstract insertPosts(posts: PostDTO[]): Promise<void>;
  abstract getPosts(): Promise<PostDTO[]>;
  abstract clearPosts(): Promise<void>;
}

export class PostsDbService extends PostsDb implements PostsDb {
  private readonly postDao?: PostDao;
  private readonly dexieAvailable: boolean;
  private memory: PostDTO[] = [];

  constructor() {
    super();
    const dexie = new Dexie('app_database');
    this.dexieAvailable = typeof indexedDB !== 'undefined';
    if (this.dexieAvailable) {
      try {
        dexie.version(1).stores({
          // `id` is the natural primary key (not auto-incremented).
          posts: 'id, title',
        });
        const posts = dexie.table<PostDTO, number>('posts');
        this.postDao = new PostDao(posts);
      } catch {
        // Schema setup failed — fall back to the in-memory store.
        this.dexieAvailable = false;
      }
    }
  }

  override async insertPosts(posts: PostDTO[]): Promise<void> {
    if (this.dexieAvailable && this.postDao) {
      await this.postDao.insertAll(posts);
      return;
    }
    this.memory = [...posts];
  }

  override async getPosts(): Promise<PostDTO[]> {
    if (this.dexieAvailable && this.postDao) {
      return this.postDao.getAll();
    }
    return [...this.memory];
  }

  override async clearPosts(): Promise<void> {
    if (this.dexieAvailable && this.postDao) {
      await this.postDao.clear();
      return;
    }
    this.memory = [];
  }
}

/**
 * PostDao — direct data-access operations for the `posts` table. Owns a single
 * Dexie table and upgrades any engine error to an `AppDatabaseException` so a
 * flaky IndexedDB never leaks a raw Dexie error upward.
 */
class PostDao {
  private readonly posts: Table<PostDTO, number>;

  constructor(posts: Table<PostDTO, number>) {
    this.posts = posts;
  }

  async insertAll(posts: PostDTO[]): Promise<void> {
    try {
      await this.posts.bulkPut(posts);
    } catch (e) {
      throw new AppDatabaseException(
        `Failed to cache posts: ${stringify(e)}`,
        { cause: e },
      );
    }
  }

  async getAll(): Promise<PostDTO[]> {
    try {
      const rows = await this.posts.toArray();
      // Validate on read too — cache corruption surfaces as a typed exception.
      return rows.map((r) =>
        postDtoFromJson(r as unknown as Record<string, unknown>),
      );
    } catch (e) {
      throw new AppDatabaseException(
        `Failed to read posts: ${stringify(e)}`,
        { cause: e },
      );
    }
  }

  async clear(): Promise<void> {
    try {
      await this.posts.clear();
    } catch (e) {
      throw new AppDatabaseException(
        `Failed to clear posts: ${stringify(e)}`,
        { cause: e },
      );
    }
  }
}
