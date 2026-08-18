import { Injectable } from '@nestjs/common';
import {
  ActivityLevel,
  PrimaryGoal,
  Prisma,
  Sex,
  UnitSystem,
  User,
  UserGoal,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type UserProfileUpdateData = {
  birthDate?: Date | null;
  sex?: Sex;
  heightCm?: Prisma.Decimal;
  primaryGoal?: PrimaryGoal;
  activityLevel?: ActivityLevel | null;
  unitSystem?: UnitSystem;
  onboardingCompletedAt?: Date;
};

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findActiveGoalForUser(userId: string): Promise<UserGoal | null> {
    return this.prisma.userGoal.findFirst({
      where: { userId, isActive: true },
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
    });
  }

  updateAvatarStorageKey(
    userId: string,
    avatarStorageKey: string,
  ): Promise<User> {
    return this.prisma.user.update({
      where: { id: userId },
      data: { avatarStorageKey },
    });
  }

  /**
   * Actualiza User y, si corresponde, el UserGoal activo en una sola tx.
   * Ownership: solo opera sobre userId del JWT.
   */
  async updateProfileWithOptionalGoal(
    userId: string,
    input: {
      userData: UserProfileUpdateData;
      targetWeightKg?: number;
    },
  ): Promise<{ user: User; activeGoal: UserGoal | null }> {
    return this.prisma.$transaction(async (tx) => {
      const hasUserPatch = Object.keys(input.userData).length > 0;
      const user = hasUserPatch
        ? await tx.user.update({
            where: { id: userId },
            data: input.userData,
          })
        : await tx.user.findUniqueOrThrow({ where: { id: userId } });

      let activeGoal: UserGoal | null = null;

      if (input.targetWeightKg !== undefined) {
        const existing = await tx.userGoal.findFirst({
          where: { userId, isActive: true },
          orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        });

        if (existing) {
          activeGoal = await tx.userGoal.update({
            where: { id: existing.id },
            data: {
              targetWeightKg: new Prisma.Decimal(input.targetWeightKg),
            },
          });
        } else {
          activeGoal = await tx.userGoal.create({
            data: {
              userId,
              targetWeightKg: new Prisma.Decimal(input.targetWeightKg),
              isActive: true,
            },
          });
        }
      } else {
        activeGoal = await tx.userGoal.findFirst({
          where: { userId, isActive: true },
          orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        });
      }

      return { user, activeGoal };
    });
  }
}
