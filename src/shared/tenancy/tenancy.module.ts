import { Global, Module } from '@nestjs/common';
import { ClinicReferences } from './clinic-references.service';

@Global()
@Module({
  providers: [ClinicReferences],
  exports: [ClinicReferences],
})
export class TenancyModule {}
