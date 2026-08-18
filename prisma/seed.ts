import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

type SeedUserInput = {
  emailEnv: string;
  passwordEnv: string;
  displayNameEnv: string;
  label: string;
};

function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') {
    throw new Error(`Falta variable de entorno obligatoria para el seed: ${name}`);
  }
  return value.trim();
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

async function upsertSeedUser(input: SeedUserInput): Promise<void> {
  const email = normalizeEmail(requireEnv(input.emailEnv));
  const password = requireEnv(input.passwordEnv);
  const displayName = requireEnv(input.displayNameEnv);

  const existing = await prisma.user.findUnique({ where: { email } });

  if (!existing) {
    const passwordHash = await argon2.hash(password);
    await prisma.user.create({
      data: {
        email,
        displayName,
        passwordHash,
        isActive: true,
      },
    });
    console.log(`Seed: usuario creado (${input.label}).`);
    return;
  }

  await prisma.user.update({
    where: { id: existing.id },
    data: {
      displayName,
    },
  });
  console.log(`Seed: usuario existente actualizado displayName (${input.label}).`);
}

async function main(): Promise<void> {
  await upsertSeedUser({
    label: 'roberto',
    emailEnv: 'SEED_USER_ROBERTO_EMAIL',
    passwordEnv: 'SEED_USER_ROBERTO_PASSWORD',
    displayNameEnv: 'SEED_USER_ROBERTO_DISPLAY_NAME',
  });

  await upsertSeedUser({
    label: 'cirmarly',
    emailEnv: 'SEED_USER_CIRMARLY_EMAIL',
    passwordEnv: 'SEED_USER_CIRMARLY_PASSWORD',
    displayNameEnv: 'SEED_USER_CIRMARLY_DISPLAY_NAME',
  });
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Error en seed';
    console.error(message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
