import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bull';
import { databaseConfig } from './config/database.config';
import { AuthModule } from './modules/auth/auth.module';
import { User } from './modules/auth/entities/user.entity';
import { Clinic } from './modules/clinics/entities/clinic.entity';
import { Professional } from './modules/professionals/entities/professional.entity';
import { Patient } from './modules/patients/entities/patient.entity';
import { Appointment } from './modules/appointments/entities/appointment.entity';
import { Evolution } from './modules/evolution/entities/evolution.entity';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ClinicsModule } from './modules/clinics/clinics.module';
import { ProfessionalsModule } from './modules/professionals/professionals.module';
import { PatientsModule } from './modules/patients/patients.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { EvolutionModule } from './modules/evolution/evolution.module';
import { ReportsModule } from './modules/reports/reports.module';
import { NotificationsModule } from './modules/notifications/notifications.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    TypeOrmModule.forRoot(databaseConfig()),
    TypeOrmModule.forFeature([
      User,
      Clinic,
      Professional,
      Patient,
      Appointment,
      Evolution,
    ]),
    BullModule.forRoot({
      redis: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
      },
    }),
    AuthModule,
    ClinicsModule,
    ProfessionalsModule,
    PatientsModule,
    AppointmentsModule,
    EvolutionModule,
    ReportsModule,
    NotificationsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
