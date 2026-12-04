import { Module } from '@nestjs/common';
import {
  AssignmentsController,
  CourseAssignmentsController,
} from './assignments.controller';
import { AssignmentsService } from './assignments.service';

@Module({
  controllers: [CourseAssignmentsController, AssignmentsController],
  providers: [AssignmentsService],
  exports: [AssignmentsService],
})
export class AssignmentsModule {}
