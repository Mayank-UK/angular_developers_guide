import {
  AppDatabaseException,
  AuthException,
  NetworkException,
  ServerException,
  TimeoutException,
} from './exceptions';
import {
  classifyError,
  errorCauseChain,
} from './classify';

/**
 * classifyError — the component-side presentation decision, pure-unit. This is
 * the one mapping every screen's error treatment depends on, so the kind +
 * severity table earns its own spec. errorCauseChain is the debugging
 * narrative builder over the standard Error.cause.
 */
describe('classifyError', () => {
  it('maps network/timeout errors to critical network', () => {
    const network = classifyError(new NetworkException('offline'));
    expect(network.kind).toBe('network');
    expect(network.severity).toBe('critical');
    expect(network.message).toBe('offline');

    const timeout = classifyError(new TimeoutException('timed out'));
    expect(timeout.kind).toBe('network');
    expect(timeout.severity).toBe('critical');
  });

  it('maps server errors to critical server', () => {
    const server = classifyError(new ServerException('boom'));
    expect(server.kind).toBe('server');
    expect(server.severity).toBe('critical');
  });

  it('maps auth errors to a non-blocking warning', () => {
    const auth = classifyError(new AuthException('401'));
    expect(auth.kind).toBe('auth');
    expect(auth.severity).toBe('warning');
  });

  it('maps database errors to critical database', () => {
    const db = classifyError(new AppDatabaseException('cache read failed'));
    expect(db.kind).toBe('database');
    expect(db.severity).toBe('critical');
  });

  it('treats untyped values as critical unknown (and stringifies them)', () => {
    const err = classifyError(new Error('something odd'));
    expect(err.kind).toBe('unknown');
    expect(err.severity).toBe('critical');
    expect(err.message).toBe('something odd');

    const primitive = classifyError('just a string');
    expect(primitive.kind).toBe('unknown');
    expect(primitive.message).toBe('just a string');
  });
});

describe('errorCauseChain', () => {
  it('renders a single error as a one-line narrative', () => {
    const chain = errorCauseChain(new NetworkException('offline'));
    expect(chain).toContain('NetworkException');
    expect(chain).toContain('offline');
  });

  it('renders an Error.cause chain oldest-first with "caused by" hops', () => {
    const network = new NetworkException('no internet');
    const dbError = new AppDatabaseException('cache read failed', {
      cause: network,
    });
    const chain = errorCauseChain(dbError);
    expect(chain).toContain('no internet');
    expect(chain).toContain('cache read failed');
    expect(chain).toContain('caused by');
    // Oldest cause first: the network line appears before the db line.
    expect(chain.indexOf('no internet')).toBeLessThan(
      chain.indexOf('cache read failed'),
    );
  });
});
