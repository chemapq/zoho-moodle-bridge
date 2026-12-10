-- CreateSchema

-- CreateEnum
CREATE TYPE "EstadoMatricula" AS ENUM ('pendiente', 'en_curso', 'matriculado', 'error');

-- CreateTable
CREATE TABLE "Curso" (
    "moodleId" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "nombreCorto" TEXT NOT NULL,
    "categoriaId" INTEGER NOT NULL,
    "categoriaNombre" TEXT,
    "visible" BOOLEAN NOT NULL,
    "inicio" TIMESTAMP(3),
    "fin" TIMESTAMP(3),
    "actualizado" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Curso_pkey" PRIMARY KEY ("moodleId")
);

-- CreateTable
CREATE TABLE "Lote" (
    "id" TEXT NOT NULL,
    "cursoMoodleId" INTEGER NOT NULL,
    "cursoNombre" TEXT NOT NULL,
    "solicitante" TEXT,
    "creado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "terminado" TIMESTAMP(3),

    CONSTRAINT "Lote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Matricula" (
    "id" TEXT NOT NULL,
    "zohoModulo" TEXT NOT NULL,
    "zohoId" TEXT NOT NULL,
    "cursoMoodleId" INTEGER NOT NULL,
    "estado" "EstadoMatricula" NOT NULL DEFAULT 'pendiente',
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "email" TEXT,
    "nombre" TEXT,
    "moodleUserId" INTEGER,
    "usuarioCreado" BOOLEAN NOT NULL DEFAULT false,
    "zohoRegistroId" TEXT,
    "progreso" DOUBLE PRECISION,
    "completado" BOOLEAN NOT NULL DEFAULT false,
    "ultimoAcceso" TIMESTAMP(3),
    "sincronizado" TIMESTAMP(3),
    "loteId" TEXT,
    "creada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizada" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Matricula_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Curso_categoriaId_idx" ON "Curso"("categoriaId");

-- CreateIndex
CREATE INDEX "Matricula_estado_idx" ON "Matricula"("estado");

-- CreateIndex
CREATE INDEX "Matricula_loteId_idx" ON "Matricula"("loteId");

-- CreateIndex
CREATE UNIQUE INDEX "Matricula_zohoModulo_zohoId_cursoMoodleId_key" ON "Matricula"("zohoModulo", "zohoId", "cursoMoodleId");

-- AddForeignKey
ALTER TABLE "Matricula" ADD CONSTRAINT "Matricula_loteId_fkey" FOREIGN KEY ("loteId") REFERENCES "Lote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

