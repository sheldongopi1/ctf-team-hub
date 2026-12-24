import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { actorInterceptor } from './actor-interceptor';

describe('actorInterceptor', () => {
  let http: HttpClient;
  let server: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([actorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    server = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    server.verify();
    localStorage.clear();
  });

  const sent = (method: string, url = '/api/challenges/5') => {
    http.request(method, url).subscribe();
    const call = server.expectOne(url);
    call.flush(null);
    return call.request.headers.get('X-Hub-Player');
  };

  it('names the player on every kind of change', () => {
    localStorage.setItem('ctfhub.me', 'Maya');

    expect(['POST', 'PUT', 'PATCH', 'DELETE'].map((method) => sent(method))).toEqual(
      Array(4).fill('Maya'),
    );
  });

  it('reads the name at every request', () => {
    expect(sent('PATCH')).toBeNull();
    localStorage.setItem('ctfhub.me', 'Maya');
    expect(sent('PATCH')).toBe('Maya');
    localStorage.setItem('ctfhub.me', 'Jax');
    expect(sent('PATCH')).toBe('Jax');
    localStorage.removeItem('ctfhub.me');
    expect(sent('PATCH')).toBeNull();
  });

  it('leaves reads and other addresses alone', () => {
    localStorage.setItem('ctfhub.me', 'Maya');

    expect(sent('GET')).toBeNull();
    expect(sent('POST', 'https://example.org/api/x')).toBeNull();
    expect(sent('POST', '/other')).toBeNull();
  });

  it('encodes a name that a header cannot hold', () => {
    localStorage.setItem('ctfhub.me', 'René +1');

    expect(sent('PATCH')).toBe('Ren%C3%A9%20%2B1');
  });
});
