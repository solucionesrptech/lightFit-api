import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, User, UserGoal } from '@prisma/client';
import { UsersRepository } from './users.repository';
import { AuthUserDto } from '../auth/jwt/access-token.types';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UserProfileDto, UserProfileGoalDto } from './dto/user-profile.dto';
import {
  dateToIsoDateOnly,
  decimalToNumberOrNull,
  isBirthDateAgeInRange,
  isOnboardingComplete,
  parseIsoDateOnly,
} from './profile.utils';
import { STORAGE_PROVIDER } from '../storage/storage.tokens';
import type { StorageProvider } from '../storage/storage-provider';
import { EnergyTargetService } from './energy-target.service';
import {
  FileValidationError,
  MAX_AVATAR_BYTES,
  validateImageBuffer,
  type ValidatedImageFile,
} from '../common/files/file-validation.util';
import {
  AVATAR_RESOURCE_PATH,
  buildAvatarStorageKey,
  mimeFromAvatarStorageKey,
} from './avatar.util';

type MulterMemoryFile = {
  buffer: Buffer;
  size: number;
  originalname: string;
  mimetype: string;
};

export type AvatarBinary = {
  body: Buffer;
  contentType: string;
};

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly usersRepository: UsersRepository,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly energyTargetService: EnergyTargetService,
  ) {}

  async getActiveProfile(userId: string): Promise<AuthUserDto> {
    const user = await this.usersRepository.findById(userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedException({
        code: 'AUTH_UNAUTHORIZED',
        message: 'No autorizado',
      });
    }

    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      timezone: user.timezone,
    };
  }

  async getProfile(userId: string): Promise<UserProfileDto> {
    const user = await this.requireActiveUser(userId);
    const activeGoal = await this.usersRepository.findActiveGoalForUser(userId);
    return this.toProfileDto(user, activeGoal);
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<UserProfileDto> {
    const current = await this.requireActiveUser(userId);

    let nextBirthDate = current.birthDate;
    if (dto.birthDate !== undefined) {
      const parsed = parseIsoDateOnly(dto.birthDate);
      if (!parsed) {
        throw new BadRequestException({
          code: 'PROFILE_INVALID_BIRTH_DATE',
          message: 'Fecha de nacimiento inválida',
        });
      }
      if (!isBirthDateAgeInRange(parsed, new Date(), 13, 100)) {
        throw new BadRequestException({
          code: 'PROFILE_INVALID_BIRTH_DATE',
          message: 'La edad debe estar entre 13 y 100 años',
        });
      }
      nextBirthDate = parsed;
    }

    const nextSex = dto.sex ?? current.sex;
    const nextHeightCm =
      dto.heightCm !== undefined
        ? new Prisma.Decimal(dto.heightCm)
        : current.heightCm;
    const nextPrimaryGoal = dto.primaryGoal ?? current.primaryGoal;

    const userData: Parameters<
      UsersRepository['updateProfileWithOptionalGoal']
    >[1]['userData'] = {};

    if (dto.birthDate !== undefined) {
      userData.birthDate = nextBirthDate;
    }
    if (dto.sex !== undefined) {
      userData.sex = nextSex;
    }
    if (dto.heightCm !== undefined) {
      userData.heightCm = nextHeightCm ?? undefined;
    }
    if (dto.primaryGoal !== undefined) {
      userData.primaryGoal = nextPrimaryGoal ?? undefined;
    }
    if (dto.activityLevel !== undefined) {
      userData.activityLevel = dto.activityLevel;
    }
    if (dto.unitSystem !== undefined) {
      userData.unitSystem = dto.unitSystem;
    }

    const wouldBeComplete = isOnboardingComplete({
      birthDate: nextBirthDate,
      heightCm: nextHeightCm,
      primaryGoal: nextPrimaryGoal,
    });

    // Solo el backend marca completado; nunca se vuelve a null al editar.
    if (wouldBeComplete && current.onboardingCompletedAt === null) {
      userData.onboardingCompletedAt = new Date();
    }

    const { user, activeGoal } =
      await this.usersRepository.updateProfileWithOptionalGoal(userId, {
        userData,
        targetWeightKg: dto.targetWeightKg,
      });

    try {
      await this.energyTargetService.recalculateForUser(userId);
    } catch (error: unknown) {
      this.logger.warn(
        `No se pudo recalcular la meta energética tras editar el perfil: ${
          error instanceof Error ? error.message : 'error desconocido'
        }`,
      );
    }

    return this.toProfileDto(user, activeGoal);
  }

  async uploadAvatar(
    userId: string,
    file: MulterMemoryFile | undefined,
  ): Promise<UserProfileDto> {
    const current = await this.requireActiveUser(userId);

    if (!file) {
      throw new HttpException(
        {
          code: 'UPLOAD_INVALID',
          message: 'Debes adjuntar un archivo en el campo file',
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    let validated: ValidatedImageFile;
    try {
      validated = validateImageBuffer({
        buffer: file.buffer,
        originalName: file.originalname,
        declaredMime: file.mimetype,
        size: file.size,
        maxBytes: MAX_AVATAR_BYTES,
      });
    } catch (error: unknown) {
      this.rethrowValidation(error);
    }

    const previousKey = current.avatarStorageKey;
    const storageKey = buildAvatarStorageKey({
      userId,
      extension: validated.extension,
    });

    await this.storage.put({
      key: storageKey,
      body: file.buffer,
      contentType: validated.mimeType,
    });

    let updated: User;
    try {
      updated = await this.usersRepository.updateAvatarStorageKey(
        userId,
        storageKey,
      );
    } catch {
      await this.compensateDeleteKey(storageKey);
      this.logger.error('Fallo al persistir avatarStorageKey tras put');
      throw new HttpException(
        {
          code: 'UPLOAD_FAILED',
          message: 'No se pudo guardar la foto de perfil',
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    if (previousKey && previousKey !== storageKey) {
      await this.safeDeletePreviousKey(previousKey);
    }

    const activeGoal = await this.usersRepository.findActiveGoalForUser(userId);
    return this.toProfileDto(updated, activeGoal);
  }

  async getAvatarBinary(userId: string): Promise<AvatarBinary> {
    const user = await this.requireActiveUser(userId);
    if (!user.avatarStorageKey) {
      throw new NotFoundException({
        code: 'AVATAR_NOT_FOUND',
        message: 'No hay foto de perfil',
      });
    }

    try {
      const body = await this.storage.get(user.avatarStorageKey);
      return {
        body,
        contentType: mimeFromAvatarStorageKey(user.avatarStorageKey),
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : '';
      if (message === 'STORAGE_NOT_FOUND') {
        throw new NotFoundException({
          code: 'AVATAR_NOT_FOUND',
          message: 'No hay foto de perfil',
        });
      }
      this.logger.warn('No se pudo leer avatar desde storage');
      throw new HttpException(
        {
          code: 'AVATAR_READ_FAILED',
          message: 'No se pudo obtener la foto de perfil',
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  private async compensateDeleteKey(storageKey: string): Promise<void> {
    try {
      await this.storage.delete(storageKey);
    } catch {
      this.logger.warn(
        'Compensación: no se pudo eliminar la clave de avatar recién creada',
      );
    }
  }

  private async safeDeletePreviousKey(storageKey: string): Promise<void> {
    try {
      await this.storage.delete(storageKey);
    } catch {
      this.logger.warn(
        'No se pudo eliminar el avatar anterior tras reemplazo exitoso',
      );
    }
  }

  private rethrowValidation(error: unknown): never {
    if (error instanceof FileValidationError) {
      const status =
        error.code === 'UPLOAD_TOO_LARGE'
          ? HttpStatus.PAYLOAD_TOO_LARGE
          : error.code === 'UPLOAD_UNSUPPORTED_MEDIA'
            ? HttpStatus.UNSUPPORTED_MEDIA_TYPE
            : HttpStatus.BAD_REQUEST;
      throw new HttpException(
        { code: error.code, message: error.message },
        status,
      );
    }
    throw error;
  }

  private async requireActiveUser(userId: string): Promise<User> {
    const user = await this.usersRepository.findById(userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedException({
        code: 'AUTH_UNAUTHORIZED',
        message: 'No autorizado',
      });
    }
    return user;
  }

  private toProfileDto(
    user: User,
    activeGoal: UserGoal | null,
  ): UserProfileDto {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      birthDate: user.birthDate ? dateToIsoDateOnly(user.birthDate) : null,
      sex: user.sex,
      heightCm: decimalToNumberOrNull(user.heightCm),
      primaryGoal: user.primaryGoal,
      activityLevel: user.activityLevel,
      unitSystem: user.unitSystem,
      timezone: user.timezone,
      onboardingCompletedAt: user.onboardingCompletedAt
        ? user.onboardingCompletedAt.toISOString()
        : null,
      avatarUrl: user.avatarStorageKey ? AVATAR_RESOURCE_PATH : null,
      activeGoal: activeGoal ? this.toGoalDto(activeGoal) : null,
    };
  }

  private toGoalDto(goal: UserGoal): UserProfileGoalDto {
    return {
      id: goal.id,
      targetWeightKg: decimalToNumberOrNull(goal.targetWeightKg),
      targetBodyFatPercent: decimalToNumberOrNull(goal.targetBodyFatPercent),
      targetDate: goal.targetDate ? dateToIsoDateOnly(goal.targetDate) : null,
      isActive: goal.isActive,
    };
  }
}
