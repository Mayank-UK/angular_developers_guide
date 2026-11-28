/**
 * Architecture-invariant spec — a regression guard for the rules documented in
 * ARCHITECTURE.md. These are static (source-scanning) tests, not runtime tests:
 * they read the .ts source files under `src/` (via Vite's `import.meta.glob`
 * raw import, resolved at build time) and fail if a forbidden dependency has
 * crept in.
 *
 * The invariants enforced here (the Angular-standard shape):
 *
 *  1. The dead Flutter-style pipeline stays dead — no `Result` envelope, no
 *     `Failure` classes, no use-case classes, no repository interface/impl pair,
 *     no `POST_REPOSITORY` / `GET_POSTS_USE_CASE` tokens, no `provideData`.
 *  2. Screens reach the posts data access ONLY through its public seam
 *     (`PostsService`, `getWiring`, the `Post` model) — never `HttpClient`, a
 *     DTO, a Dexie table/DAO, or a concrete `PostsApiService` / `PostsDbService`
 *     / `AppDatabaseImpl`. Documented teaching-zone exceptions:
 *       - the database-handling demo wiring file (deliberately composes the
 *         demo's DI bindings at component scope), and
 *       - `state_management/rxjs_server_state/**` (a self-contained HttpClient
 *         / RxJS teaching module with its own scoped client).
 *  3. Folder boundaries: `core/` never imports `features/` or `shared/`;
 *     `shared/` never imports `features/`; a feature never imports another
 *     feature (the posts data-access/domain is the one sanctioned shared seam).
 *  5. No `enum` declarations — the project uses const-object + literal unions
 *     (erasable-only TypeScript).
 *
 * Real ES `import` statements always start at column 0 in this codebase. To
 * avoid false-positives on the teaching screens' embedded code samples (which
 * also place `import` at column 0 inside template literals), we strip template
 * literals + comments before matching.
 */
import { describe, it, expect } from 'vitest';

// Eager raw-text import of every .ts file under src/. Keys are root-absolute
// paths beginning with `/src/...` (Vite convention). The `glob`/`import.meta`
// types come from Vite at bundle time, so suppress the TS checker here.
const ALL_TS: Record<string, string> = (
  // @ts-expect-error — import.meta.glob is provided by the Vite bundler.
  import.meta.glob('/src/**/*.ts', {
    query: '?raw',
    import: 'default',
    eager: true,
  })
) as Record<string, string>;

/** All .ts source files (specs included) keyed by their root-absolute path. */
const FILES = Object.entries(ALL_TS);

/** Filter to source files under a given top-level dir (e.g. /src/app). */
function under(prefix: string): Array<[string, string]> {
  return FILES.filter(([path]) => path.startsWith(prefix));
}

/**
 * Replace template-literal and comment contents with spaces (preserving
 * newlines so line numbers/structure are intact), so a column-0-anchored import
 * regex only matches REAL ES imports. Handles nested `${...}` interpolation,
 * escaped quotes/backticks, and `//` + `/* *​/` comments.
 */
function stripStringsAndComments(src: string): string {
  let out = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let braceDepth = 0; // ${...} nesting inside a backtick
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];

    // Inside a backtick template literal.
    if (inBacktick) {
      if (c === '\\') {
        // Escaped char — blank both, keep newline shape.
        out += src[i] === '\n' ? '\n' : ' ';
        out += next === '\n' ? '\n' : ' ';
        i += 2;
        continue;
      }
      if (c === '$' && next === '{') {
        braceDepth++;
        out += '  ';
        i += 2;
        continue;
      }
      if (braceDepth > 0) {
        if (c === '{') braceDepth++;
        else if (c === '}') braceDepth--;
        out += c === '\n' ? '\n' : ' ';
        i++;
        continue;
      }
      if (c === '`') {
        inBacktick = false;
        out += ' ';
        i++;
        continue;
      }
      out += c === '\n' ? '\n' : ' ';
      i++;
      continue;
    }

    // Inside a single-quoted string.
    if (inSingle) {
      if (c === '\\') {
        out += ' '.repeat(2);
        i += 2;
        continue;
      }
      if (c === "'") inSingle = false;
      out += c === '\n' ? '\n' : c;
      i++;
      continue;
    }

    // Inside a double-quoted string.
    if (inDouble) {
      if (c === '\\') {
        out += ' '.repeat(2);
        i += 2;
        continue;
      }
      if (c === '"') inDouble = false;
      out += c === '\n' ? '\n' : c;
      i++;
      continue;
    }

    // Top-level: detect comment / string openings.
    if (c === '/' && next === '/') {
      while (i < src.length && src[i] !== '\n') {
        out += ' ';
        i++;
      }
      continue;
    }
    if (c === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
        out += src[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < src.length) {
        out += '  ';
        i += 2;
      }
      continue;
    }
    if (c === "'") {
      inSingle = true;
      out += c;
      i++;
      continue;
    }
    if (c === '"') {
      inDouble = true;
      out += c;
      i++;
      continue;
    }
    if (c === '`') {
      inBacktick = true;
      out += ' ';
      i++;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/**
 * Extract real ES-module import specifiers from a source string. Matches lines
 * that start at column 0 with `import` (optional `type`) and end with a
 * `from '…'`/`from "…"` specifier, spanning multiple lines if needed. Template
 * literals and comments are stripped first so embedded code samples are
 * excluded.
 */
interface RealImport {
  /** The module specifier exactly as written. */
  readonly spec: string;
  /** The named bindings imported from it (type modifiers stripped). */
  readonly names: readonly string[];
}

function realImports(source: string): readonly RealImport[] {
  const clean = stripStringsAndComments(source);
  const re = /^import\b(?<clause>[^;]*?)\bfrom\s+['"](?<spec>[^'"]+)['"]/gms;
  const out: RealImport[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) !== null) {
    const clause = m!.groups!['clause']!.replace(/\btype\s+/g, '');
    const names = (clause.match(/[A-Za-z_$][\w$]*/g) ?? []).filter(
      (n) => n !== 'import',
    );
    out.push({ spec: m!.groups!['spec']!, names });
  }
  return out;
}

describe('architecture invariants', () => {
  describe('1. the Flutter-style pipeline stays dead', () => {
    // Symbols that must never be imported anywhere again.
    const BANNED = new Set([
      'Result',
      'success',
      'failed',
      'Failure',
      'FailureSeverity',
      'NetworkFailure',
      'ServerFailure',
      'CacheFailure',
      'AuthFailure',
      'DatabaseFailure',
      'UnknownFailure',
      'GetPostsUseCase',
      'PostRepository',
      'PostRepositoryImpl',
      'POST_REPOSITORY',
      'GET_POSTS_USE_CASE',
      'provideData',
      'safeRepositoryCall',
      'mapExceptionToFailure',
      'chainedCacheFailure',
      'forwardNetworkFailure',
      'guardedApiCall',
      'PostRemoteDataSource',
      'AppDatabase',
      'AppDatabaseImpl',
      'FakeApiService',
      'FakeAppDatabase',
      'PostDAO',
    ]);

    it('no file imports a dead-pipeline symbol', () => {
      const offenders: string[] = [];
      for (const [path, src] of FILES) {
        for (const imp of realImports(src)) {
          for (const name of imp.names) {
            if (BANNED.has(name)) offenders.push(`${path} imports ${name}`);
          }
        }
      }
      expect(offenders).toEqual([]);
    });

    it('no dead-pipeline module is imported by path', () => {
      const offenders: string[] = [];
      for (const [path, src] of FILES) {
        // Directory depth of this file under /src
        // ('/src/app/x.ts' -> 1 dir segment: 'app').
        const dirDepth = path.split('/').length - 3;
        for (const { spec } of realImports(src)) {
          // Specs that ESCAPE src/app entirely into the old top-level layers.
          const ups = (spec.match(/\.\.\//g) ?? []).length;
          const rest = spec.replace(/^(\.\.\/)+/, '');
          if (
            ups >= dirDepth &&
            (rest.startsWith('domain/') || rest.startsWith('data/'))
          ) {
            offenders.push(`${path} -> ${spec}`);
            continue;
          }
          // Old core/data modules that no longer exist.
          if (
            /(^|\/)core\/result\b/.test(spec) ||
            /error-handling\/(failure|guards)\b/.test(spec) ||
            /(^|\/)data\/(providers|remote|local|repositories|fake)\b/.test(spec)
          ) {
            offenders.push(`${path} -> ${spec}`);
          }
        }
      }
      expect(offenders).toEqual([]);
    });
  });

  describe('2. screens reach the posts data access only through its seam', () => {
    const VIEWS_PREFIX = '/src/app/features/';
    // The posts feature is the seam OWNER — its own data-access/domain files
    // legitimately import HttpClient/Dexie/DTOs and are out of scope here.
    const SEAM_OWNER = VIEWS_PREFIX + 'posts/';
    const EXCEPTION_FILES = new Set<string>([
      // Documented teaching wiring file — composes the demo's component-scoped
      // DI bindings (PostsApi/PostsDb/PostsService) for the cache demo.
      VIEWS_PREFIX + 'database-handling/pages/demo-cache-wiring.ts',
    ]);
    // Documented self-contained HttpClient/RxJS teaching module — every file
    // under this directory is part of the demo and may import HttpClient etc.
    const EXCEPTION_DIRS = [
      VIEWS_PREFIX + 'state-management/pages/rxjs-server-state/',
    ];
    const isException = (path: string): boolean =>
      path.startsWith(SEAM_OWNER) ||
      EXCEPTION_FILES.has(path) ||
      EXCEPTION_DIRS.some((d) => path.startsWith(d));

    // Concrete symbols screens must never import directly. The abstract-class
    // CONTRACTS (PostsApi / PostsDb) are the sanctioned seam for DI introspection
    // (the Dependency-management screen resolves them) — concretes are not.
    const BANNED_SYMBOL_RES = [
      /\bPostsApiService\b/,
      /\bFakePostsApi\b/,
      /\bPostsDbService\b/,
      /\bFakePostsDb\b/,
      /\bPostDao\b/,
      /\bPostDTO\b/,
      /\bDexie\b/,
      /\bHttpClient\b/,
    ];

    it('view files exist (sanity)', () => {
      expect(under(VIEWS_PREFIX).length).toBeGreaterThan(0);
    });

    it('no view imports a banned concrete data symbol (except documented zones)', () => {
      const offenders: string[] = [];
      for (const [path, src] of under(VIEWS_PREFIX)) {
        if (isException(path)) continue;
        for (const imp of realImports(src)) {
          for (const name of imp.names) {
            for (const re of BANNED_SYMBOL_RES) {
              if (re.test(name)) offenders.push(`${path} imports ${name}`);
            }
          }
        }
      }
      expect(offenders).toEqual([]);
    });

    it('only the seam (PostsService / contracts / getWiring / demo helpers) is imported from data-access', () => {
      const offenders: string[] = [];
      const ALLOWED = new Set([
        'PostsService',
        'PostsApi',
        'PostsDb',
        'getWiring',
        'Post',
        'provideDemoPosts',
        'DemoCacheAdmin',
        'DemoRemoteDataSource',
        'classifyError',
        'errorCauseChain',
        'ClassifiedError',
        'ERROR_KIND',
      ]);
      for (const [path, src] of under(VIEWS_PREFIX)) {
        if (isException(path)) continue;
        for (const imp of realImports(src)) {
          if (!/data-access/.test(imp.spec)) continue;
          for (const n of imp.names) {
            if (!ALLOWED.has(n)) {
              offenders.push(`${path} imports ${n} from ${imp.spec}`);
            }
          }
        }
      }
      expect(offenders).toEqual([]);
    });
  });

  describe('3. no enum declarations (erasable-only TS)', () => {
    it('no .ts file under src/ declares an enum', () => {
      const offenders: string[] = [];
      for (const [path, src] of FILES) {
        if (/\benum\s+[A-Za-z_$][\w$]*\s*[{(]/.test(src)) offenders.push(path);
      }
      expect(offenders).toEqual([]);
    });
  });

  describe('4. folder boundaries (folders-by-feature)', () => {
    /** True if a relative specifier resolves into the given top dir. */
    function specIn(spec: string, top: string): boolean {
      if (!spec.startsWith('.')) return false;
      return new RegExp(`(^|/)${top}/`).test(spec);
    }

    it('core/ never imports features/ or shared/', () => {
      const offenders: string[] = [];
      for (const [path, src] of under('/src/app/core/')) {
        for (const { spec } of realImports(src)) {
          if (specIn(spec, 'features') || specIn(spec, 'shared')) {
            offenders.push(`${path} -> ${spec}`);
          }
        }
      }
      expect(offenders).toEqual([]);
    });

    it('shared/ never imports features/', () => {
      const offenders: string[] = [];
      for (const [path, src] of under('/src/app/shared/')) {
        for (const { spec } of realImports(src)) {
          if (specIn(spec, 'features')) offenders.push(`${path} -> ${spec}`);
        }
      }
      expect(offenders).toEqual([]);
    });

    it('a feature never imports another feature (only posts data-access/domain are shared seams)', () => {
      const FEATURES_ROOT = '/src/app/features/';
      const featureDirs = new Set(
        under(FEATURES_ROOT)
          .map(([p]) => p.slice(FEATURES_ROOT.length).split('/')[0])
          .filter(Boolean),
      );
      const offenders: string[] = [];
      for (const [path, src] of under(FEATURES_ROOT)) {
        const own = path.slice(FEATURES_ROOT.length).split('/')[0];
        // The file's directory depth INSIDE its feature (1 = directly under
        // features/<own>/x.ts). An import with fewer ../ hops than that depth
        // cannot escape the feature, so it is internal by construction.
        // Directory depth inside the feature: 'pages/ngrx-view.ts' -> 1.
        const dirDepth =
          path.slice(FEATURES_ROOT.length + own.length + 1).split('/').length -
          2 + 1;
        for (const { spec } of realImports(src)) {
          if (!spec.startsWith('.')) continue;
          const ups = (spec.match(/\.\.\//g) ?? []).length;
          if (ups <= dirDepth) continue; // stays inside the feature
          const rest = spec.replace(/^(\.\.\/)+/, '');
          const first = rest.split('/')[0];
          if (!featureDirs.has(first) || first === own) continue;
          // The one sanctioned cross-feature seam: the posts feature's
          // data-access + domain (the shared posts data story).
          if (
            first === 'posts' &&
            /^posts\/(data-access|domain)\//.test(rest)
          ) {
            continue;
          }
          offenders.push(`${path} -> ${spec}`);
        }
      }
      expect(offenders).toEqual([]);
    });
  });
});
