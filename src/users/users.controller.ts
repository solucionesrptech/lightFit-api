import {
  Body,
  Controller,
  Get,
  Header,
  Patch,
  Post,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { MAX_AVATAR_BYTES } from '../common/files/file-validation.util';
import { UsersService } from './users.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Controller('users/me')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('profile')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async getProfile(@CurrentUser('userId') userId: string) {
    const data = await this.usersService.getProfile(userId);
    return { data };
  }

  @Patch('profile')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async updateProfile(
    @CurrentUser('userId') userId: string,
    @Body() dto: UpdateProfileDto,
  ) {
    const data = await this.usersService.updateProfile(userId, dto);
    return { data };
  }

  @Post('avatar')
  @Throttle({ default: { limit: 10, ttl: 600_000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_AVATAR_BYTES,
        files: 1,
      },
    }),
  )
  async uploadAvatar(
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
  ) {
    const data = await this.usersService.uploadAvatar(userId, file);
    return { data };
  }

  @Get('avatar')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Header('Cache-Control', 'private, no-cache')
  async getAvatar(
    @CurrentUser('userId') userId: string,
  ): Promise<StreamableFile> {
    const avatar = await this.usersService.getAvatarBinary(userId);
    return new StreamableFile(avatar.body, {
      type: avatar.contentType,
      disposition: 'inline',
    });
  }
}
