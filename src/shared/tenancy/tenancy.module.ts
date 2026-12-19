import { Global, Module } from '@nestjs/common';
import { ClinicReferences } from './clinic-references.service';
import { StaffAccounts } from './staff-accounts.service';

@Global()
@Module({
  providers: [ClinicReferences, StaffAccounts],
  exports: [ClinicReferences, StaffAccounts],
})
export class TenancyModule {}
