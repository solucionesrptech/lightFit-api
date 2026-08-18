# LightFit API

API REST de **LightFit**, aplicación de progreso físico y salud. Este repositorio es **solo el backend**: NestJS, Prisma y PostgreSQL (Neon). No incluye el frontend.

El cliente web vive en un repositorio aparte: [`lightFit-web`](https://github.com/solucionesrptech/lightFit-web).

## Propósito

Exponer un monolito modular por HTTP para autenticación, perfil, mediciones (incluido OCR de báscula), meta energética, agua, actividad y alimentación. El frontend nunca accede a Prisma ni a Neon.

## Arquitectura

Monolito modular NestJS. Flujo habitual:

`Controller → Service → Repository → Prisma → PostgreSQL`

Facade solo donde hace falta coordinar varios pasos (importación OCR). Ownership: el `userId` sale del JWT, nunca del body del cliente. Nada de medición OCR se persiste como definitiva sin confirmación del usuario. Las imágenes no se guardan como binario en PostgreSQL.

## Módulos existentes

| Módulo | Rol |
|--------|-----|
| `prisma` | Cliente Prisma |
| `storage` | Almacenamiento de archivos (LOCAL en desarrollo) |
| `auth` | Login, refresh httpOnly, logout, `/me` |
| `users` | Perfil, avatar, agua, meta energética |
| `measurements` | Historial, tendencias, import OCR (usa `ocr`) |
| `ocr` | Proveedor Gemini o deshabilitado |
| `activities` | Hub de reto, sesiones, planificador determinista |
| `nutrition` | Plan semanal, logs, código de barras (Open Food Facts) |

No hay Swagger/OpenAPI publicado en esta versión.

## Stack

NestJS, TypeScript, Prisma 6, PostgreSQL (Neon). API REST.

## Requisitos

- Node.js 20 o superior
- npm 10 o superior
- Proyecto PostgreSQL propio (Neon u otro). **No uses credenciales ajenas.**

## Instalación

```bash
npm install
copy .env.example .env
```

Completa `.env` con **tus** valores. No subas `.env` a Git.

## Variables de entorno

| Variable | Uso |
|----------|-----|
| `PORT` | Puerto HTTP (default `3201`) |
| `DATABASE_URL` | URL pooled de PostgreSQL |
| `JWT_ACCESS_SECRET` | Secreto del access token (mín. 16 caracteres) |
| `JWT_ACCESS_TTL_SECONDS` | Duración del access (p. ej. `900`) |
| `REFRESH_TOKEN_TTL_SECONDS` | Duración del refresh (p. ej. `604800`) |
| `COOKIE_SECURE` | `false` en HTTP local; `true` en HTTPS |
| `CORS_ORIGIN` | Origen del frontend (`http://localhost:3200` en local) |
| `UPLOAD_LOCAL_ROOT` | Opcional. Raíz de uploads LOCAL |
| `OCR_PROVIDER` | Opcional. `gemini` activa OCR |
| `GEMINI_API_KEY` | Obligatoria solo si `OCR_PROVIDER=gemini` |
| `OCR_GEMINI_MODELS` / `GEMINI_MODEL` | Opcional. Modelos Gemini |
| `OCR_TIMEOUT_MS` | Opcional. Timeout OCR (default 15000) |
| `SEED_USER_*` | Solo para seed local; usa correos y claves **ficticios** |

Los nombres reales y placeholders seguros están en `.env.example`.

## Migraciones

```bash
npx prisma validate
npm run prisma:generate
npx prisma migrate deploy
```

En desarrollo también: `npm run prisma:migrate:dev`. **No ejecutes `prisma migrate reset` contra datos reales.**

## Seed

Opcional, idempotente, lee `SEED_USER_*` del entorno (no hay contraseñas en el código):

```bash
npm run prisma:seed
```

Crea el usuario si no existe; si existe solo actualiza `displayName`. No imprime contraseñas.

## Scripts

| Script | Descripción |
|--------|-------------|
| `npm run start:dev` | Watch en [http://localhost:3201/api/v1](http://localhost:3201/api/v1) |
| `npm run build` | Compilación Nest |
| `npm run start:prod` | `node dist/main` |
| `npm run lint` | ESLint |
| `npm run test` | Jest (unitarias en `src`) |
| `npm run test:e2e` | e2e |
| `npm run prisma:generate` | Cliente Prisma |
| `npm run prisma:validate` | Valida el schema |
| `npm run prisma:migrate:dev` | Migraciones en desarrollo |
| `npm run prisma:studio` | Prisma Studio |
| `npm run prisma:seed` | Seed de usuarios |

Health: [http://localhost:3201/api/v1/health](http://localhost:3201/api/v1/health)

## Tests

```bash
npm test
```

Cubren auth, perfil, mediciones/import, energía, actividad, nutrición y utilidades. No sustituyen pruebas manuales de OCR con fotos reales.

## Build y ejecución

```bash
npm run build
npm run start:prod
```

Requiere `.env` válido y PostgreSQL accesible.

## Seguridad y ownership

- Autenticación JWT (access) + cookie httpOnly de refresh (`lf_refresh`).
- Los repositorios filtran por `userId` del token.
- Throttle global y límites más estrictos en login e imports.
- OCR: no se confirma una medición sin revisión del usuario.
- Storage LOCAL no debe usarse con `NODE_ENV=production`.

## Estado actual

API usable en local: auth, perfil, mediciones, OCR Gemini opcional, energía, agua, actividad (reto 4 semanas) y nutrición. El plan de actividad no se persiste como tabla de reto; se calcula y las sesiones sí se guardan.

## Roadmap breve

- Persistir reto/adaptaciones de actividad
- Progresión por patrón de ejercicio
- Storage de objetos en producción (no LOCAL)
- OpenAPI/Swagger si hace falta documentar contratos

## Aviso médico

Las metas, rutinas y lecturas de báscula son **orientativas**. **No sustituyen atención médica** ni un diagnóstico. Consulta a un profesional ante condiciones preexistentes o síntomas.
