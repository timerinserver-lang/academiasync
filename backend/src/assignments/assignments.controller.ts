import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AssignmentsService } from './assignments.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Assignments & Rubrics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('courses/:courseId/assignments')
export class CourseAssignmentsController {
  constructor(private service: AssignmentsService) {}

  @Get()
  list(
    @Param('courseId', ParseIntPipe) courseId: number,
    @CurrentUser() actor: any,
  ) {
    return this.service.listForCourse(courseId, actor);
  }

  @Post()
  @Roles('ADMIN', 'INSTRUCTOR')
  create(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.create(courseId, dto, actor);
  }
}

@ApiTags('Assignments & Rubrics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('assignments')
export class AssignmentsController {
  constructor(private service: AssignmentsService) {}

  @Get('upcoming')
  upcoming(@CurrentUser() actor: any) {
    return this.service.upcoming(actor);
  }

  @Get(':id')
  getOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() actor: any) {
    return this.service.getOne(id, actor);
  }
}
