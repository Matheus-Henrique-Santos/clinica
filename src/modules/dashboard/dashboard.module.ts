import { Module } from '@nestjs/common';
import { HolidaysModule } from '../holidays/holidays.module';
import { DashboardController } from './controllers/dashboard.controller';
import { DashboardService } from './services/dashboard.service';

@Module({
  imports: [HolidaysModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
