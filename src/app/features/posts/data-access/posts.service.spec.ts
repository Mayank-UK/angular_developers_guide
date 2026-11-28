import { TestBed } from '@angular/core/testing';
import { Logger } from '../../../core/config/logger';
import {
  AppDatabaseException,
  NetworkException,
  ServerException,
} from '../../../core/error-handling/exceptions';
import { PostsService } from './posts.service';
import { PostsApi } from './posts-api';
import { PostsDb } from './posts-db';
import type { PostDTO } from './post.dto';

/**
 * PostsService — the offline-first caching policy, unit-tested against fake
 * API/DB doubles bound through the same abstract-class contracts the app uses.
 * No HTTP, no Dexie, no DOM: TestBed only provides the three service deps.
 */

const DTOS: PostDTO[] = [
  { id: 1, title: 'One', body: 'first' },
  { id: 2, title: 'Two', body: 'second' },
];

/** Fake transport: either returns canned DTOs or throws. */
class FakeApi extends PostsApi {
  constructor(
    private readonly posts: PostDTO[],
    private readonly error: unknown = null,
  ) {
    super();
  }
  override async getPosts(): Promise<PostDTO[]> {
    if (this.error !== null) throw this.error;
    return [...this.posts];
  }
}

/** Fake cache: controllable store + failure modes. */
class FakeDb extends PostsDb {
  store: PostDTO[] = [];
  failRead = false;
  override async insertPosts(posts: PostDTO[]): Promise<void> {
    this.store = [...posts];
  }
  override async getPosts(): Promise<PostDTO[]> {
    if (this.failRead) {
      throw new AppDatabaseException('cache read failed');
    }
    return [...this.store];
  }
  override async clearPosts(): Promise<void> {
    this.store = [];
  }
}

function setup(api: PostsApi, db: PostsDb): PostsService {
  TestBed.configureTestingModule({
    providers: [
      { provide: PostsApi, useValue: api },
      { provide: PostsDb, useValue: db },
      { provide: Logger, useValue: new Logger('test', false) },
    ],
  });
  return TestBed.inject(PostsService);
}

describe('PostsService', () => {
  it('returns mapped domain posts on success and writes through to the cache', async () => {
    const db = new FakeDb();
    const service = setup(new FakeApi(DTOS), db);

    const posts = await service.getPosts();

    expect(posts).toEqual([
      { id: 1, title: 'One', body: 'first' },
      { id: 2, title: 'Two', body: 'second' },
    ]);
    expect(db.store).toEqual(DTOS); // write-through happened
    expect(service.notice()).toBeNull();
  });

  it('serves the warm cache with a notice when the fetch fails', async () => {
    const db = new FakeDb();
    db.store = DTOS; // warm cache
    const service = setup(
      new FakeApi([], new NetworkException('Simulated offline')),
      db,
    );

    const posts = await service.getPosts();

    expect(posts.map((p) => p.id)).toEqual([1, 2]); // stale data served
    expect(service.notice()).toContain('cache');
  });

  it('re-throws the original typed error when the cache is cold', async () => {
    const upstream = new ServerException('Server returned 500');
    const service = setup(new FakeApi([], upstream), new FakeDb());

    let caught: unknown = null;
    try {
      await service.getPosts();
    } catch (e) {
      caught = e;
    }
    expect(caught).toBe(upstream);
  });

  it('chains the cache error over the upstream error when the fallback also fails', async () => {
    const upstream = new NetworkException('Simulated offline');
    const db = new FakeDb();
    db.failRead = true;
    const service = setup(new FakeApi([], upstream), db);

    let caught: unknown = null;
    try {
      await service.getPosts();
    } catch (e) {
      caught = e;
    }
    expect(caught instanceof AppDatabaseException).toBe(true);
    const dbError = caught as AppDatabaseException;
    expect(dbError.message).toContain('Cache fallback failed');
    expect(dbError.cause).toBe(upstream);
  });

  it('clears the notice at the start of every call', async () => {
    const db = new FakeDb();
    const service = setup(new FakeApi(DTOS), db);
    service.notice.set('stale notice from a previous call');

    await service.getPosts();

    expect(service.notice()).toBeNull();
  });
});
