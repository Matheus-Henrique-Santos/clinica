import { Module } from '@nestjs/common';
import { HolidaysModule } from '../holidays/holidays.module';
import { DashboardController } from './controllers/dashboard.controller';
import {
  DASHBOARD_CLOCK,
  DashboardService,
} from './services/dashboard.service';

@Module({
  imports: [HolidaysModule],
  controllers: [DashboardController],
  providers: [
    DashboardService,
    { provide: DASHBOARD_CLOCK, useValue: () => new Date() },
  ],
})
export class DashboardModule {}
