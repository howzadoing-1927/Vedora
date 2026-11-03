import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { TrialService } from './trial.service';

function parsePageNumbers(raw?: string): number[] | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return undefined;
    const numbers = parsed.map((value) => Number(value)).filter((value) => Number.isInteger(value) && value > 0);
    return numbers.length ? numbers : undefined;
  } catch {
    return undefined;
  }
}

@UseGuards(JwtAuthGuard)
@Controller('trial')
export class TrialController {
  constructor(private readonly trial: TrialService) {}

  @Get()
  overview(@CurrentUser('id') userId: string) {
    return this.trial.overview(userId);
  }

  @Get('students/:slot')
  student(@CurrentUser('id') userId: string, @Param('slot') slot: string) {
    return this.trial.student(userId, Number(slot));
  }

  @Get('students/:slot/grading-result')
  gradingResult(
    @CurrentUser('id') userId: string,
    @Param('slot') slot: string,
    @Query('style') style?: string,
  ) {
    return this.trial.gradingResult(userId, Number(slot), style === 'hinglish' ? 'hinglish' : 'en');
  }

  @Post('students/:slot/submit')
  @UseInterceptors(FilesInterceptor('files', 20, { storage: memoryStorage(), limits: { fileSize: 16 * 1024 * 1024 } }))
  submit(
    @CurrentUser('id') userId: string,
    @Param('slot') slot: string,
    @Body('answerText') answerText?: string,
    @Body('pageNumbers') pageNumbersRaw?: string,
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    return this.trial.submit(userId, Number(slot), {
      answerText,
      files: files ?? [],
      pageNumbers: parsePageNumbers(pageNumbersRaw),
    });
  }
}
