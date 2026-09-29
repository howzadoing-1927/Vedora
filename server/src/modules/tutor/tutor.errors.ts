/** R12. The API maps this to HTTP 409. */
export class TutorStateError extends Error {
  readonly code = 'closed';

  constructor() {
    super('Tutor session is closed');
    this.name = 'TutorStateError';
  }
}

/** Unknown fixture question outside tests. The API maps this to HTTP 503. */
export class TutorContentUnavailable extends Error {
  readonly code = 'content_unavailable';

  constructor() {
    super('Tutor content is unavailable');
    this.name = 'TutorContentUnavailable';
  }
}
