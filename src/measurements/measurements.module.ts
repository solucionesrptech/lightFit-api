import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OcrModule } from '../ocr/ocr.module';
import { UsersModule } from '../users/users.module';
import { BodyMeasurementWeightTrendController } from './body-measurement-weight-trend.controller';
import { BodyMeasurementsController } from './body-measurements.controller';
import { BodyMeasurementsRepository } from './body-measurements.repository';
import { BodyMeasurementsService } from './body-measurements.service';
import { MeasurementImportFacade } from './imports/measurement-import.facade';
import { MeasurementImportsController } from './imports/measurement-imports.controller';
import { MeasurementImportsService } from './imports/measurement-imports.service';
import { MeasurementImportsRepository } from './imports/measurement-imports.repository';
import { UploadedImagesRepository } from './imports/uploaded-images.repository';

@Module({
  imports: [AuthModule, OcrModule, UsersModule],
  controllers: [
    BodyMeasurementsController,
    BodyMeasurementWeightTrendController,
    MeasurementImportsController,
  ],
  providers: [
    BodyMeasurementsService,
    BodyMeasurementsRepository,
    MeasurementImportsService,
    MeasurementImportFacade,
    MeasurementImportsRepository,
    UploadedImagesRepository,
  ],
})
export class MeasurementsModule {}
