
import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { RoutinesModule } from './routines/routines.module';
import { BrandsModule } from './brands/brands.module';
import { AssessmentsModule } from './assessments/assessments.module';
import { CarePlansModule } from './care-plans/care-plans.module';
import { AnalyticsModule } from './analytics/analytics.module';


@Module({
  imports: [
    PrismaModule,
    UsersModule,
    AuthModule,
    BrandsModule,
    AssessmentsModule,
    CarePlansModule,
    RoutinesModule,
    AnalyticsModule,
  ],
})
export class AppModule {}
