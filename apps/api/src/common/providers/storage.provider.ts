import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { BadRequestException, Injectable } from '@nestjs/common';
import { new_uuidv7 } from '../security/crypto.util';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_CSV_TYPES = new Set(['text/csv', 'application/csv', 'application/vnd.ms-excel']);
const ALLOWED_TICKET_IMAGE_TYPES = new Set(['image/jpeg', 'image/png']);

export interface UploadPresignInput {
  business_id: string;
  content_type: string;
  size: number;
  kind: 'csv_import' | 'ticket_attachment';
}

export interface UploadPresignResult {
  upload_url: string;
  s3_key: string;
}

export abstract class StorageProvider {
  abstract create_upload_url(input: UploadPresignInput): Promise<UploadPresignResult>;
  abstract read_object(key: string): Promise<Buffer>;
}

function validate_upload_request(input: UploadPresignInput): string {
  if (input.size <= 0 || input.size > MAX_UPLOAD_BYTES) {
    throw new BadRequestException({
      code: 'UPLOAD_TOO_LARGE',
      message: 'File size must be between 1 byte and 5 MB.',
    });
  }
  const normalized_type = input.content_type.toLowerCase().split(';')[0]?.trim() ?? '';
  if (input.kind === 'ticket_attachment') {
    if (!ALLOWED_TICKET_IMAGE_TYPES.has(normalized_type)) {
      throw new BadRequestException({
        code: 'INVALID_FILE_TYPE',
        message: 'Only JPG and PNG images are allowed for ticket attachments.',
      });
    }
    const ext = normalized_type === 'image/png' ? 'png' : 'jpg';
    return `businesses/${input.business_id}/tickets/${new_uuidv7()}.${ext}`;
  }
  if (!ALLOWED_CSV_TYPES.has(normalized_type)) {
    throw new BadRequestException({
      code: 'INVALID_FILE_TYPE',
      message: 'Only CSV files are allowed for P1 imports.',
    });
  }
  return `businesses/${input.business_id}/imports/${new_uuidv7()}.csv`;
}

export function assert_safe_storage_key(key: string): void {
  if (
    !key ||
    key.startsWith('/') ||
    key.includes('..') ||
    key.includes('\\') ||
    !/^businesses\/[0-9a-f-]+\/imports\/[0-9a-f-]+\.csv$/i.test(key)
  ) {
    throw new BadRequestException({
      code: 'INVALID_STORAGE_KEY',
      message: 'Invalid storage key.',
    });
  }
}

@Injectable()
export class LocalStorageProvider extends StorageProvider {
  private readonly base_dir = resolve(process.env.LOCAL_UPLOAD_DIR ?? '/tmp/messmate-uploads');

  private sign(key: string, expires_at: number): string {
    const secret = process.env.CSRF_SECRET ?? 'local-dev-csrf-secret-change-in-prod';
    return createHmac('sha256', secret).update(`${key}:${expires_at}`).digest('hex');
  }

  verify_signature(key: string, expires_at: number, sig: string): boolean {
    if (Date.now() > expires_at) {
      return false;
    }
    const expected = this.sign(key, expires_at);
    const a = Buffer.from(sig, 'hex');
    const b = Buffer.from(expected, 'hex');
    if (a.length !== b.length) {
      return false;
    }
    return timingSafeEqual(a, b);
  }

  async create_upload_url(input: UploadPresignInput): Promise<UploadPresignResult> {
    const s3_key = validate_upload_request(input);
    const expires_at = Date.now() + 5 * 60 * 1000;
    const sig = this.sign(s3_key, expires_at);
    const encoded_key = encodeURIComponent(s3_key);
    return {
      upload_url: `/api/v1/dev-uploads/${encoded_key}?expires=${expires_at}&sig=${sig}`,
      s3_key,
    };
  }

  async write_object(key: string, content: Buffer): Promise<void> {
    assert_safe_storage_key(key);
    if (content.byteLength > MAX_UPLOAD_BYTES) {
      throw new BadRequestException({
        code: 'UPLOAD_TOO_LARGE',
        message: 'Uploaded file exceeds 5 MB.',
      });
    }
    const target_path = resolve(join(this.base_dir, key));
    if (!target_path.startsWith(this.base_dir)) {
      throw new BadRequestException({ code: 'INVALID_STORAGE_KEY', message: 'Invalid path.' });
    }
    await mkdir(join(target_path, '..'), { recursive: true });
    await writeFile(target_path, content);
  }

  async read_object(key: string): Promise<Buffer> {
    assert_safe_storage_key(key);
    const target_path = resolve(join(this.base_dir, key));
    if (!target_path.startsWith(this.base_dir)) {
      throw new BadRequestException({ code: 'INVALID_STORAGE_KEY', message: 'Invalid path.' });
    }
    return readFile(target_path);
  }
}

@Injectable()
export class S3StorageProvider extends StorageProvider {
  private readonly s3 = new S3Client({
    region: process.env.AWS_REGION ?? 'ap-south-1',
  });
  private readonly bucket = process.env.S3_BUCKET ?? 'messmate-local';

  async create_upload_url(input: UploadPresignInput): Promise<UploadPresignResult> {
    const s3_key = validate_upload_request(input);
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: s3_key,
      ContentType: 'text/csv',
      ContentLength: input.size,
    });
    const upload_url = await getSignedUrl(this.s3, command, { expiresIn: 300 });
    return { upload_url, s3_key };
  }

  async read_object(key: string): Promise<Buffer> {
    assert_safe_storage_key(key);
    const result = await this.s3.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
    const bytes = await result.Body?.transformToByteArray();
    if (!bytes) {
      throw new BadRequestException({ code: 'IMPORT_FILE_MISSING', message: 'File not found.' });
    }
    return Buffer.from(bytes);
  }
}

export function create_storage_provider(): StorageProvider {
  const mode = process.env.STORAGE_PROVIDER ?? 'local';
  if (mode === 's3') {
    return new S3StorageProvider();
  }
  return new LocalStorageProvider();
}
