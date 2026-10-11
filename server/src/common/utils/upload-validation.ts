import { BadRequestException } from '@nestjs/common';

/** Signature checks reject disguised HTML/scripts; parsers still need resource limits. */
export function validateStudentUpload(buffer: Buffer, mimeType: string): string {
  let detected: string | null = null;
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') detected = 'application/pdf';
  else if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) detected = 'image/png';
  else if (buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) detected = 'image/jpeg';
  else if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') detected = 'image/webp';
  else if (['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii'))) detected = 'image/gif';
  else if (buffer.subarray(4, 8).toString('ascii') === 'ftyp' &&
    ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(buffer.subarray(8, 12).toString('ascii'))) detected = 'image/heic';
  const claimed = mimeType.toLowerCase().split(';')[0].trim().replace('image/jpg', 'image/jpeg').replace('image/heif', 'image/heic');
  if (!detected || (claimed && claimed !== 'application/octet-stream' && claimed !== detected)) {
    throw new BadRequestException('Upload a valid PDF, PNG, JPEG, WEBP, GIF, or HEIC file');
  }
  return detected;
}
