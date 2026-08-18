import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { MAX_UPLOAD_BYTES } from './file-validation.util';
import { MeasurementImportFacade } from './measurement-import.facade';
import { MeasurementImportsService } from './measurement-imports.service';

@Controller('measurements/imports')
@UseGuards(JwtAuthGuard)
export class MeasurementImportsController {
  constructor(
    private readonly importsService: MeasurementImportsService,
    private readonly importFacade: MeasurementImportFacade,
  ) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 600_000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_UPLOAD_BYTES,
        files: 1,
      },
    }),
  )
  async upload(
    @CurrentUser('userId') userId: string,
    @UploadedFile()
    file:
      | {
          buffer: Buffer;
          size: number;
          originalname: string;
          mimetype: string;
        }
      | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.importsService.uploadCapture(userId, file);
    res.status(result.httpStatus);
    return { data: result.body };
  }

  @Post(':id/process')
  @Throttle({ default: { limit: 10, ttl: 600_000 } })
  async process(
    @CurrentUser('userId') userId: string,
    @Param('id') importId: string,
  ) {
    const data = await this.importFacade.process(userId, importId);
    return { data };
  }

  @Post(':id/confirm')
  @Throttle({ default: { limit: 20, ttl: 600_000 } })
  async confirm(
    @CurrentUser('userId') userId: string,
    @Param('id') importId: string,
    @Body() body: unknown,
  ) {
    const data = await this.importFacade.confirm(userId, importId, body);
    return { data };
  }

  @Get(':id')
  async getOne(
    @CurrentUser('userId') userId: string,
    @Param('id') importId: string,
  ) {
    const data = await this.importFacade.getPreview(userId, importId);
    return { data };
  }

  @Post(':id/reject')
  async reject(
    @CurrentUser('userId') userId: string,
    @Param('id') importId: string,
  ) {
    const data = await this.importFacade.reject(userId, importId);
    return { data };
  }
}
