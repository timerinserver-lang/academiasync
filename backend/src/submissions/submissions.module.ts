import { Module } from '@nestjs/common';
import {
  AssignmentSubmissionsController,
  SubmissionsController,
} from './submissions.controller';
import { SubmissionsService } from './submissions.service';

@Module({
  controllers: [AssignmentSubmissionsController, SubmissionsController],
  providers: [SubmissionsService],
  exports: [SubmissionsService],
})
export class SubmissionsModule {}
