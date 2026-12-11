import { Module } from '@nestjs/common';
import {
  AssignmentSubmissionsController,
  SubmissionFilesController,
  SubmissionsController,
} from './submissions.controller';
import { SubmissionsService } from './submissions.service';

@Module({
  controllers: [
    AssignmentSubmissionsController,
    SubmissionFilesController,
    SubmissionsController,
  ],
  providers: [SubmissionsService],
  exports: [SubmissionsService],
})
export class SubmissionsModule {}
