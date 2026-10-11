import { Global, Module } from '@nestjs/common';
import { StorageService } from './storage.service';
import { FileAccessService } from './file-access.service';

@Global()
@Module({ providers: [StorageService, FileAccessService], exports: [StorageService, FileAccessService] })
export class StorageModule {}
