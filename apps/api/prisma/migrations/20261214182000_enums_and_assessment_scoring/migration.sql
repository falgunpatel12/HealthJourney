-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CUSTOMER', 'ADMIN');

-- CreateEnum
CREATE TYPE "AssessmentStatus" AS ENUM ('SUBMITTED', 'REVIEWED');

-- CreateEnum
CREATE TYPE "AssessmentSeverity" AS ENUM ('LOW', 'MODERATE', 'HIGH');

-- CreateEnum
CREATE TYPE "CarePlanStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'PAUSED');

-- CreateEnum
CREATE TYPE "TimeOfDay" AS ENUM ('MORNING', 'AFTERNOON', 'EVENING');

-- AlterTable: User.role -> UserRole
ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "User"
  ALTER COLUMN "role" TYPE "UserRole"
  USING (
    CASE UPPER(TRIM("role"))
      WHEN 'ADMIN' THEN 'ADMIN'::"UserRole"
      ELSE 'CUSTOMER'::"UserRole"
    END
  );
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'CUSTOMER'::"UserRole";

-- AlterTable: Assessment.status -> AssessmentStatus & add scoring columns
ALTER TABLE "Assessment" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Assessment"
  ALTER COLUMN "status" TYPE "AssessmentStatus"
  USING (
    CASE UPPER(TRIM("status"))
      WHEN 'REVIEWED' THEN 'REVIEWED'::"AssessmentStatus"
      ELSE 'SUBMITTED'::"AssessmentStatus"
    END
  );
ALTER TABLE "Assessment" ALTER COLUMN "status" SET DEFAULT 'SUBMITTED'::"AssessmentStatus";

ALTER TABLE "Assessment"
  ADD COLUMN "score" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "severity" "AssessmentSeverity" NOT NULL DEFAULT 'LOW',
  ADD COLUMN "rootCauses" JSONB,
  ADD COLUMN "recommendedPlan" JSONB;

-- AlterTable: CarePlan.status -> CarePlanStatus
ALTER TABLE "CarePlan" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "CarePlan"
  ALTER COLUMN "status" TYPE "CarePlanStatus"
  USING (
    CASE UPPER(TRIM("status"))
      WHEN 'COMPLETED' THEN 'COMPLETED'::"CarePlanStatus"
      WHEN 'PAUSED' THEN 'PAUSED'::"CarePlanStatus"
      ELSE 'ACTIVE'::"CarePlanStatus"
    END
  );
ALTER TABLE "CarePlan" ALTER COLUMN "status" SET DEFAULT 'ACTIVE'::"CarePlanStatus";

-- AlterTable: RoutineTask.timeOfDay -> TimeOfDay
ALTER TABLE "RoutineTask" ALTER COLUMN "timeOfDay" DROP DEFAULT;
ALTER TABLE "RoutineTask"
  ALTER COLUMN "timeOfDay" TYPE "TimeOfDay"
  USING (
    CASE UPPER(TRIM("timeOfDay"))
      WHEN 'AFTERNOON' THEN 'AFTERNOON'::"TimeOfDay"
      WHEN 'EVENING' THEN 'EVENING'::"TimeOfDay"
      ELSE 'MORNING'::"TimeOfDay"
    END
  );
ALTER TABLE "RoutineTask" ALTER COLUMN "timeOfDay" SET DEFAULT 'MORNING'::"TimeOfDay";
