import { Module } from '@nestjs/common';
import { DocForgeClient } from './doc-forge.client';
import { ReceiptsController } from './receipts.controller';
import { ReceiptsService } from './receipts.service';

@Module({
  providers: [ReceiptsService, DocForgeClient],
  controllers: [ReceiptsController],
})
export class ReceiptsModule {}
