import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bull';
import { databaseConfig } from './config/database.config';
import { appConfig } from './config';
import { validateEnvironment } from './config/env.validation';
import { entities } from './database/entities';
import { AuthModule } from './modules/auth/auth.module';
import { TenancyModule } from './shared/tenancy/tenancy.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ClinicsModule } from './modules/clinics/clinics.module';
import { ProfessionalsModule } from './modules/professionals/professionals.module';
import { PatientsModule } from './modules/patients/patients.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { EvolutionModule } from './modules/evolution/evolution.module';
import { AiModule } from './modules/ai/ai.module';
import { ReportsModule } from './modules/reports/reports.module';
import { HolidaysModule } from './modules/holidays/holidays.module';
import { AvailabilityModule } from './modules/availability/availability.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ReceiptsModule } from './modules/receipts/receipts.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { OpenApiModule } from './openapi/openapi.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validate: validateEnvironment,
    }),
    TypeOrmModule.forRootAsync({ useFactory: databaseConfig }),
    TypeOrmModule.forFeature(entities),
    BullModule.forRootAsync({
      useFactory: () => ({ redis: appConfig().redis }),
    }),
    TenancyModule,
    AuthModule,
    ClinicsModule,
    ProfessionalsModule,
    PatientsModule,
    AppointmentsModule,
    EvolutionModule,
    AiModule,
    ReportsModule,
    NotificationsModule,
    HolidaysModule,
    AvailabilityModule,
    ReceiptsModule,
    DashboardModule,
    OpenApiModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
