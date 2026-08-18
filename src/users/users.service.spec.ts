import { BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import {
  ActivityLevel,
  PrimaryGoal,
  Prisma,
  Sex,
  UnitSystem,
  User,
  UserGoal,
} from '@prisma/client';
import { UsersService } from './users.service';
import type {
  UserProfileUpdateData,
  UsersRepository,
} from './users.repository';
import { UpdateProfileDto } from './dto/update-profile.dto';
import type { StorageProvider } from '../storage/storage-provider';
import { MAX_AVATAR_BYTES } from '../common/files/file-validation.util';
import type { EnergyTargetService } from './energy-target.service';

function buildUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    email: 'roberto@example.com',
    displayName: 'Roberto',
    passwordHash: 'hash',
    heightCm: null,
    sex: Sex.UNSPECIFIED,
    birthDate: null,
    timezone: 'America/Santiago',
    primaryGoal: null,
    activityLevel: null,
    unitSystem: UnitSystem.METRIC,
    onboardingCompletedAt: null,
    avatarStorageKey: null,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function buildGoal(overrides: Partial<UserGoal> = {}): UserGoal {
  return {
    id: 'goal-1',
    userId: 'user-1',
    targetWeightKg: new Prisma.Decimal(90),
    targetBodyFatPercent: null,
    targetDate: null,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function jpegFile(
  overrides: Partial<{
    buffer: Buffer;
    size: number;
    originalname: string;
    mimetype: string;
  }> = {},
) {
  const buffer =
    overrides.buffer ??
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
  return {
    buffer,
    size: overrides.size ?? buffer.byteLength,
    originalname: overrides.originalname ?? 'avatar.jpg',
    mimetype: overrides.mimetype ?? 'image/jpeg',
  };
}

type UpdateProfileCall = {
  userData: UserProfileUpdateData;
  targetWeightKg?: number;
};

describe('UsersService profile', () => {
  const findById = jest.fn();
  const findActiveGoalForUser = jest.fn();
  const updateProfileWithOptionalGoal = jest.fn();
  const updateAvatarStorageKey = jest.fn();
  const storagePut = jest.fn();
  const storageGet = jest.fn();
  const storageDelete = jest.fn();

  const repository = {
    findById,
    findActiveGoalForUser,
    updateProfileWithOptionalGoal,
    updateAvatarStorageKey,
  } as unknown as UsersRepository;

  const storage = {
    kind: 'LOCAL' as const,
    put: storagePut,
    get: storageGet,
    delete: storageDelete,
  } as unknown as StorageProvider;

  const energyTarget = {
    recalculateForUser: jest.fn().mockResolvedValue({
      target: null,
      reason: 'ENERGY_TARGET_NO_WEIGHT',
    }),
  };

  const service = new UsersService(
    repository,
    storage,
    energyTarget as unknown as EnergyTargetService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  function lastUpdateCall(): UpdateProfileCall {
    const calls = updateProfileWithOptionalGoal.mock.calls as Array<
      [string, UpdateProfileCall]
    >;
    const last = calls[calls.length - 1];
    if (!last) {
      throw new Error('updateProfileWithOptionalGoal no fue llamado');
    }
    return last[1];
  }

  it('getProfile devuelve activeGoal cuando existe', async () => {
    findById.mockResolvedValue(buildUser());
    findActiveGoalForUser.mockResolvedValue(buildGoal());

    const profile = await service.getProfile('user-1');

    expect(profile.activeGoal?.targetWeightKg).toBe(90);
    expect(profile.onboardingCompletedAt).toBeNull();
    expect(profile.avatarUrl).toBeNull();
    expect(findActiveGoalForUser).toHaveBeenCalledWith('user-1');
  });

  it('getProfile expone avatarUrl relativa cuando hay avatarStorageKey', async () => {
    findById.mockResolvedValue(
      buildUser({ avatarStorageKey: 'users/user-1/avatar/abc.jpg' }),
    );
    findActiveGoalForUser.mockResolvedValue(null);

    const profile = await service.getProfile('user-1');

    expect(profile.avatarUrl).toBe('/users/me/avatar');
  });

  it('updateProfile completa onboarding y crea UserGoal con targetWeightKg', async () => {
    const incomplete = buildUser();
    findById.mockResolvedValue(incomplete);

    const completed = buildUser({
      birthDate: new Date('1990-05-15T00:00:00.000Z'),
      sex: Sex.MALE,
      heightCm: new Prisma.Decimal(178),
      primaryGoal: PrimaryGoal.LOSE_WEIGHT,
      activityLevel: ActivityLevel.MODERATE,
      onboardingCompletedAt: new Date('2026-08-12T12:00:00.000Z'),
    });
    const goal = buildGoal({ targetWeightKg: new Prisma.Decimal(95.5) });
    updateProfileWithOptionalGoal.mockResolvedValue({
      user: completed,
      activeGoal: goal,
    });

    const dto: UpdateProfileDto = {
      birthDate: '1990-05-15',
      sex: Sex.MALE,
      heightCm: 178,
      primaryGoal: PrimaryGoal.LOSE_WEIGHT,
      activityLevel: ActivityLevel.MODERATE,
      targetWeightKg: 95.5,
    };

    const profile = await service.updateProfile('user-1', dto);

    expect(profile.onboardingCompletedAt).not.toBeNull();
    expect(profile.activeGoal?.targetWeightKg).toBe(95.5);
    const call = lastUpdateCall();
    expect(call.targetWeightKg).toBe(95.5);
    expect(call.userData.primaryGoal).toBe(PrimaryGoal.LOSE_WEIGHT);
    expect(call.userData.onboardingCompletedAt).toBeInstanceOf(Date);
  });

  it('permite completar onboarding con sex UNSPECIFIED', async () => {
    findById.mockResolvedValue(buildUser());
    const completed = buildUser({
      birthDate: new Date('1992-01-01T00:00:00.000Z'),
      sex: Sex.UNSPECIFIED,
      heightCm: new Prisma.Decimal(165),
      primaryGoal: PrimaryGoal.IMPROVE_HEALTH,
      onboardingCompletedAt: new Date('2026-08-12T12:00:00.000Z'),
    });
    updateProfileWithOptionalGoal.mockResolvedValue({
      user: completed,
      activeGoal: null,
    });

    await service.updateProfile('user-1', {
      birthDate: '1992-01-01',
      sex: Sex.UNSPECIFIED,
      heightCm: 165,
      primaryGoal: PrimaryGoal.IMPROVE_HEALTH,
    });

    const call = lastUpdateCall();
    expect(call.userData.sex).toBe(Sex.UNSPECIFIED);
    expect(call.userData.onboardingCompletedAt).toBeInstanceOf(Date);
  });

  it('no limpia onboardingCompletedAt en ediciones posteriores', async () => {
    const alreadyDone = buildUser({
      birthDate: new Date('1990-05-15T00:00:00.000Z'),
      sex: Sex.FEMALE,
      heightCm: new Prisma.Decimal(170),
      primaryGoal: PrimaryGoal.GAIN_MUSCLE,
      onboardingCompletedAt: new Date('2026-07-01T00:00:00.000Z'),
    });
    findById.mockResolvedValue(alreadyDone);
    updateProfileWithOptionalGoal.mockResolvedValue({
      user: { ...alreadyDone, heightCm: new Prisma.Decimal(171) },
      activeGoal: null,
    });

    await service.updateProfile('user-1', { heightCm: 171 });

    expect(lastUpdateCall().userData.onboardingCompletedAt).toBeUndefined();
  });

  it('tras updateProfile recalcula la meta energética', async () => {
    findById.mockResolvedValue(
      buildUser({
        birthDate: new Date('1990-01-01T00:00:00.000Z'),
        heightCm: new Prisma.Decimal(170),
        primaryGoal: PrimaryGoal.GAIN_MUSCLE,
        onboardingCompletedAt: new Date('2026-07-01T00:00:00.000Z'),
      }),
    );
    updateProfileWithOptionalGoal.mockResolvedValue({
      user: buildUser({
        heightCm: new Prisma.Decimal(171),
        primaryGoal: PrimaryGoal.GAIN_MUSCLE,
        onboardingCompletedAt: new Date('2026-07-01T00:00:00.000Z'),
      }),
      activeGoal: null,
    });

    await service.updateProfile('user-1', {
      heightCm: 171,
      primaryGoal: PrimaryGoal.GAIN_MUSCLE,
    });

    expect(energyTarget.recalculateForUser).toHaveBeenCalledWith('user-1');
  });

  it('rechaza birthDate con edad inválida', async () => {
    findById.mockResolvedValue(buildUser());

    await expect(
      service.updateProfile('user-1', { birthDate: '2020-01-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('uploadAvatar guarda en storage, actualiza key y elimina el anterior', async () => {
    const previous = 'users/user-1/avatar/old.jpg';
    findById.mockResolvedValue(buildUser({ avatarStorageKey: previous }));
    updateAvatarStorageKey.mockImplementation((_id: string, key: string) =>
      Promise.resolve(buildUser({ avatarStorageKey: key })),
    );
    findActiveGoalForUser.mockResolvedValue(null);
    storagePut.mockResolvedValue(undefined);
    storageDelete.mockResolvedValue(undefined);

    const profile = await service.uploadAvatar('user-1', jpegFile());

    expect(storagePut).toHaveBeenCalledTimes(1);
    const putCalls = storagePut.mock.calls as Array<
      [{ key: string; contentType: string }]
    >;
    const putArg = putCalls[0]?.[0];
    if (!putArg) {
      throw new Error('storage.put no recibió argumentos');
    }
    expect(putArg.key).toMatch(/^users\/user-1\/avatar\/.+\.jpg$/);
    expect(putArg.contentType).toBe('image/jpeg');
    expect(updateAvatarStorageKey).toHaveBeenCalledWith('user-1', putArg.key);
    expect(storageDelete).toHaveBeenCalledWith(previous);
    expect(profile.avatarUrl).toBe('/users/me/avatar');
  });

  it('uploadAvatar rechaza archivo mayor a 2 MB', async () => {
    findById.mockResolvedValue(buildUser());
    const buffer = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      Buffer.alloc(MAX_AVATAR_BYTES),
    ]);

    await expect(
      service.uploadAvatar(
        'user-1',
        jpegFile({ buffer, size: buffer.byteLength }),
      ),
    ).rejects.toMatchObject({
      status: HttpStatus.PAYLOAD_TOO_LARGE,
    });
    expect(storagePut).not.toHaveBeenCalled();
  });

  it('uploadAvatar rechaza formato inválido', async () => {
    findById.mockResolvedValue(buildUser());

    await expect(
      service.uploadAvatar(
        'user-1',
        jpegFile({
          buffer: Buffer.from('not-an-image'),
          originalname: 'x.txt',
          mimetype: 'text/plain',
        }),
      ),
    ).rejects.toBeInstanceOf(HttpException);
    expect(storagePut).not.toHaveBeenCalled();
  });

  it('uploadAvatar compensates delete si falla la persistencia', async () => {
    findById.mockResolvedValue(buildUser());
    storagePut.mockResolvedValue(undefined);
    updateAvatarStorageKey.mockRejectedValue(new Error('db down'));
    storageDelete.mockResolvedValue(undefined);

    await expect(
      service.uploadAvatar('user-1', jpegFile()),
    ).rejects.toMatchObject({ status: HttpStatus.INTERNAL_SERVER_ERROR });

    expect(storageDelete).toHaveBeenCalledTimes(1);
  });
});
