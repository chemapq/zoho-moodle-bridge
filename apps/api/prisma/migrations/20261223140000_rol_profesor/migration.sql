-- CreateEnum
CREATE TYPE "RolMoodle" AS ENUM ('estudiante', 'profesor');

-- AlterTable
ALTER TABLE "Matricula" ADD COLUMN     "rol" "RolMoodle" NOT NULL DEFAULT 'estudiante';
