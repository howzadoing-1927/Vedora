import { validateStudentUpload } from './upload-validation';

describe('student upload signatures', () => {
  it('accepts a PDF header with the correct MIME', () => {
    expect(validateStudentUpload(Buffer.from('%PDF-1.7\n'), 'application/pdf')).toBe('application/pdf');
  });
  it('accepts PNG and normalizes an unspecified MIME', () => {
    expect(validateStudentUpload(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), 'application/octet-stream')).toBe('image/png');
  });
  it.each(['image/png', 'application/pdf', 'image/svg+xml'])('rejects HTML disguised as %s', (mime) => {
    expect(() => validateStudentUpload(Buffer.from('<html><script>alert(1)</script></html>'), mime)).toThrow();
  });
  it('rejects a claimed image that is actually a PDF', () => {
    expect(() => validateStudentUpload(Buffer.from('%PDF-1.7\n'), 'image/png')).toThrow();
  });
});
